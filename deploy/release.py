"""Run in the deployment container with /site, /config and /payload mounts.
Only Buildings files and the marked Buildings nginx fragment may be changed.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sys
import tarfile
from datetime import datetime, timezone

SITE = Path('/site')
CONFIG = Path('/config')
PAYLOAD = Path('/payload')
LIVE = CONFIG / 'nginx.conf'
BEGIN = '    # BEGIN BUILDINGS CURRENT STANDARD'
END = '    # END BUILDINGS CURRENT STANDARD'
PATTERN = re.compile(re.escape(BEGIN) + r'.*?' + re.escape(END) + r'\n?', re.S)
sha = lambda data: hashlib.sha256(data).hexdigest()

def load():
    info = json.loads((PAYLOAD / 'request.json').read_text())
    assert re.fullmatch(r'\d{8}T\d{6}Z-[0-9a-f]{12}', info['releaseId'])
    return info

def fragment(config):
    # Preserve the existing host's security headers, scoped to Buildings too: nginx
    # stops inheriting parent add_header directives once Cache-Control is added.
    headers = '\n'.join('    ' + line for line in config.splitlines()
                        if re.match(r'^    add_header (?!Cache-Control)', line))
    # Cloudflare injects the host's analytics beacon; use the same explicit
    # allowance already present on the site's newer demo-specific policies.
    if 'https://static.cloudflareinsights.com' not in headers:
        headers = headers.replace("script-src 'self'", "script-src 'self' https://static.cloudflareinsights.com")
    if 'https://cloudflareinsights.com' not in headers:
        headers = headers.replace("connect-src 'self'", "connect-src 'self' https://cloudflareinsights.com")
    assert 'X-Content-Type-Options' in headers and 'Content-Security-Policy' in headers
    def location(route, body, cache):
        return (f'    location {route} {{\n{body}\n'
                f'        add_header Cache-Control "{cache}" always;\n{headers}\n    }}\n')
    text = BEGIN + '\n'
    for route in ['/buildings', '/buildings/', '/buildings/current']:
        text += location('= ' + route, '        return 302 https://play.forgeng.dev/buildings/current/$is_args$args;', 'no-store')
    text += location('= /buildings/current/', '        limit_except GET HEAD { deny all; }\n        try_files /buildings/current/index.html =404;', 'no-store, must-revalidate, no-cache')
    text += location('^~ /buildings/api/v1/', '        limit_except GET HEAD { deny all; }\n        add_header Access-Control-Allow-Origin "*" always;\n        alias /usr/share/nginx/html/buildings/current/api/v1/;\n        try_files $uri =404;', 'no-store, must-revalidate, no-cache')
    text += location('^~ /buildings/current/', '        limit_except GET HEAD { deny all; }\n        try_files $uri =404;', 'no-store, must-revalidate, no-cache')
    text += location('^~ /buildings/releases/', '        limit_except GET HEAD { deny all; }\n        add_header Access-Control-Allow-Origin "*" always;\n        try_files $uri $uri/index.html =404;', 'public, max-age=31536000, immutable')
    return text + END + '\n'

def stage():
    info = load()
    archive = PAYLOAD / 'release.tar.gz'
    assert sha(archive.read_bytes()) == info['archiveSha256'], 'Archive checksum differs'
    project = SITE / 'buildings'
    releases = project / 'releases'
    releases.mkdir(parents=True, exist_ok=True)
    target = releases / info['releaseId']
    assert not target.exists(), 'Immutable release already exists'
    tmp = releases / ('.' + info['releaseId'] + '.staging')
    assert not tmp.exists()
    tmp.mkdir()
    with tarfile.open(archive, 'r:gz') as tar:
        for member in tar.getmembers():
            path = Path(member.name)
            assert not path.is_absolute() and '..' not in path.parts
            assert member.isfile() or member.isdir(), 'No archive links/special files'
        tar.extractall(tmp, filter='data')
    sums = (tmp / 'SHA256SUMS').read_text().splitlines()
    listed = set()
    for line in sums:
        expected, name = line.split('  ', 1)
        path = Path(name)
        assert not path.is_absolute() and '..' not in path.parts
        assert sha((tmp / path).read_bytes()) == expected, f'Bad checksum: {name}'
        listed.add(name)
    actual = {str(p.relative_to(tmp)) for p in tmp.rglob('*') if p.is_file() and p.name != 'SHA256SUMS'}
    assert actual == listed, 'Unlisted release files'
    meta = json.loads((tmp / 'release.json').read_text())
    assert meta['releaseId'] == info['releaseId']
    assert meta['baseUrl'] in (tmp / 'index.html').read_text(), 'Unpinned index'
    for p in tmp.rglob('*'):
        os.chmod(p, 0o555 if p.is_dir() else 0o444)
    os.chmod(tmp, 0o555)
    tmp.rename(target)
    stage_config(info)

def stage_config(info):
    project = SITE / 'buildings'
    before = LIVE.read_text()
    assert before.count(BEGIN) <= 1 and before.count(END) == before.count(BEGIN)
    block = fragment(before)
    candidate = PATTERN.sub(block, before) if BEGIN in before else before.replace('    # Insert inside', block + '\n    # Insert inside', 1)
    assert block in candidate
    candidate_path = CONFIG / ('buildings-candidate-' + info['releaseId'] + '.conf')
    candidate_path.write_text(candidate)
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    backup = CONFIG / 'backups' / ('buildings-' + info['releaseId'] + '-' + stamp)
    backup.mkdir(mode=0o750)
    (backup / 'nginx.conf').write_text(before)
    current = project / 'current'
    assert not current.exists() or current.is_symlink(), 'current must be a symlink'
    record = {**info, 'configBeforeSha256':sha(before.encode()), 'candidateSha256':sha(candidate.encode()),
              'candidate':str(candidate_path), 'backup':str(backup),
              'previousCurrent':os.readlink(current) if current.is_symlink() else None}
    (PAYLOAD / 'staged.json').write_text(json.dumps(record, indent=2)+'\n')
    (backup / 'receipt.json').write_text(json.dumps(record, indent=2)+'\n')
    print(json.dumps(record))

def restage():
    info = load()
    target = SITE / 'buildings' / 'releases' / info['releaseId']
    assert target.is_dir()
    for line in (target / 'SHA256SUMS').read_text().splitlines():
        expected, name = line.split('  ', 1)
        assert sha((target / name).read_bytes()) == expected, 'Immutable release changed'
    stage_config(info)

def activate():
    info = json.loads((PAYLOAD / 'staged.json').read_text())
    assert sha(LIVE.read_bytes()) == info['configBeforeSha256'], 'Live nginx changed; restage from fresh config'
    project = SITE / 'buildings'
    current = project / 'current'
    assert (os.readlink(current) if current.is_symlink() else None) == info['previousCurrent'], 'current changed'
    candidate = Path(info['candidate']).read_bytes()
    assert sha(candidate) == info['candidateSha256']
    # Preserve inode: nginx.conf is a live file bind mount.
    temporary = project / ('.current-' + info['releaseId'])
    temporary.symlink_to('releases/' + info['releaseId'])
    original = LIVE.read_bytes()
    try:
        LIVE.write_bytes(candidate)
        os.replace(temporary, current)
    except Exception:
        if sha(LIVE.read_bytes()) == info['candidateSha256']:
            LIVE.write_bytes(original)
        temporary.unlink(missing_ok=True)
        raise
    print('Activated ' + info['releaseId'])

def rollback():
    info = json.loads((PAYLOAD / 'staged.json').read_text())
    before = (Path(info['backup']) / 'nginx.conf').read_text()
    old_block = PATTERN.search(before)
    latest = LIVE.read_text()
    assert latest.count(BEGIN) == 1
    current = SITE / 'buildings' / 'current'
    assert current.is_symlink() and os.readlink(current) == 'releases/' + info['releaseId']
    candidate_block = PATTERN.search(Path(info['candidate']).read_text())
    assert PATTERN.search(latest).group(0) == candidate_block.group(0), 'Buildings policy changed after activation'
    # Restore our fragment only, preserving concurrent changes to other games.
    LIVE.write_text(PATTERN.sub(old_block.group(0) if old_block else '', latest))
    if info['previousCurrent']:
        temporary = current.with_name('.current-rollback')
        temporary.symlink_to(info['previousCurrent'])
        os.replace(temporary, current)
    else:
        current.unlink()
    print('Rolled back Buildings; immutable release retained')

{'stage':stage, 'restage':restage, 'activate':activate, 'rollback':rollback}[sys.argv[1]]()
