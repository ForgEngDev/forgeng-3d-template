// src/animals/species.ts
var e = (e, t) => [{
	id: "natural",
	label: e,
	primary: [
		1,
		1,
		1
	]
}, ...t], t = [
	{
		kind: "wolf",
		label: "Gray Wolf",
		scientificName: "Canis lupus",
		category: "Canid",
		inspectHeight: .44,
		inspectDistance: 2.25,
		coats: e("Timber Gray", [
			{
				id: "arctic",
				label: "Arctic White",
				primary: [
					1.22,
					1.25,
					1.3
				]
			},
			{
				id: "obsidian",
				label: "Black Timber",
				primary: [
					.46,
					.48,
					.52
				]
			},
			{
				id: "tawny",
				label: "Autumn Tawny",
				primary: [
					1.14,
					.92,
					.72
				]
			}
		])
	},
	{
		kind: "fox",
		label: "Red Fox",
		scientificName: "Vulpes vulpes",
		category: "Canid",
		inspectHeight: .28,
		inspectDistance: 1.55,
		coats: e("Russet Red", [{
			id: "silver",
			label: "Silver Fox",
			primary: [
				.68,
				.72,
				.78
			]
		}, {
			id: "snow",
			label: "Snow Fox",
			primary: [
				1.24,
				1.24,
				1.28
			]
		}])
	},
	{
		kind: "deer",
		label: "Red Stag",
		scientificName: "Cervus elaphus",
		category: "Cervid",
		inspectHeight: .74,
		inspectDistance: 3.1,
		coats: e("Autumn Chestnut", [{
			id: "winter",
			label: "Winter Dun",
			primary: [
				.86,
				.88,
				.92
			]
		}, {
			id: "white",
			label: "White Hart",
			primary: [
				1.25,
				1.24,
				1.22
			]
		}])
	},
	{
		kind: "bear",
		label: "Brown Bear",
		scientificName: "Ursus arctos",
		category: "Ursid",
		inspectHeight: .62,
		inspectDistance: 2.95,
		coats: e("Grizzly Brown", [
			{
				id: "kodiak",
				label: "Golden Kodiak",
				primary: [
					1.18,
					1,
					.78
				]
			},
			{
				id: "black",
				label: "Black Bear",
				primary: [
					.42,
					.44,
					.48
				]
			},
			{
				id: "polar",
				label: "Polar White",
				primary: [
					1.3,
					1.32,
					1.35
				]
			}
		])
	},
	{
		kind: "hare",
		label: "Forest Rabbit",
		scientificName: "Lepus europaeus",
		category: "Lagomorph",
		inspectHeight: .2,
		inspectDistance: 1.15,
		coats: e("Meadow Brown", [{
			id: "winter",
			label: "Winter White",
			primary: [
				1.25,
				1.26,
				1.28
			]
		}, {
			id: "dark",
			label: "Dusk Hare",
			primary: [
				.64,
				.6,
				.56
			]
		}])
	}
];
function n(e) {
	return t.find((t) => t.kind === e) ?? t[0];
}
// src/animals/animalMaterials.ts
var r = 256;
function i(e, t) {
	let n = Math.sin(e * 127.1 + t * 311.7) * 43758.5453123;
	return n - Math.floor(n);
}
function a(e, t, n, r) {
	let a = Math.floor(e), o = Math.floor(t), s = e - a, c = t - o, l = s * s * (3 - 2 * s), u = c * c * (3 - 2 * c), d = (a % n + n) % n, f = (d + 1) % n, p = (o % r + r) % r, m = (p + 1) % r, h = i(d, p), g = i(f, p), _ = i(d, m), v = i(f, m);
	return h + (g - h) * l + (_ - h) * u + (h - g - _ + v) * l * u;
}
function o() {
	let e = new Float32Array(r * r);
	for (let t = 0; t < r; t++) for (let n = 0; n < r; n++) {
		let i = n / r, o = t / r, s = a(i * 10, o * 52, 10, 52), c = a(i * 22 + 3.1, o * 104 + 1.7, 22, 104), l = a(i * 44 + 7.4, o * 180 + 5.2, 44, 180), u = a(i * 6, o * 16, 6, 16);
		e[t * r + n] = s * .42 + c * .3 + l * .16 + u * .12;
	}
	let t = new Uint8Array(new ArrayBuffer(r * r * 4)), n = new Uint8Array(new ArrayBuffer(r * r * 4)), i = (t, n) => e[(n % r + r) % r * r + (t % r + r) % r];
	for (let e = 0; e < r; e++) for (let a = 0; a < r; a++) {
		let o = (e * r + a) * 4, s = i(a, e), c = Math.round((.8 + s * .25) * 255), l = Math.max(0, Math.min(255, c));
		t[o] = l, t[o + 1] = l, t[o + 2] = l, t[o + 3] = 255;
		let u = (i(a + 1, e) - i(a - 1, e)) * 2.4, d = (i(a, e + 1) - i(a, e - 1)) * 3.1, f = -u, p = -d, m = 1, h = Math.hypot(f, p, m) || 1;
		f /= h, p /= h, m /= h, n[o] = Math.round((f * .5 + .5) * 255), n[o + 1] = Math.round((p * .5 + .5) * 255), n[o + 2] = Math.round((m * .5 + .5) * 255), n[o + 3] = 255;
	}
	return {
		albedo: t,
		normal: n
	};
}
function s() {
	let e = new Uint8Array(new ArrayBuffer(r * r * 4)), t = [];
	for (let e = 0; e < 19; e++) {
		let n = (e + .5) / 19, r = Math.sin(n * Math.PI), a = i(e * 3.7, 1.3), o = i(e * 5.1, 4.9);
		t.push({
			center: .08 + n * .84 + (a - .5) * .03,
			width: .045 + r * .035 + o * .015,
			length: .36 + r * .58 + (a - .5) * .14,
			curve: (n - .5) * .12 + (o - .5) * .04,
			tint: .84 + o * .22
		});
	}
	for (let n = 0; n < r; n++) {
		let i = n / 255;
		for (let a = 0; a < r; a++) {
			let o = a / 255, s = 0, c = .9;
			for (let e of t) {
				if (i > e.length) continue;
				let t = i / e.length, n = e.center + e.curve * t * t, r = e.width * (1 - t) ** .78, a = Math.abs(o - n) / Math.max(.004, r);
				if (a < 1) {
					let n = 1 - a * a, r = Math.min(1, i * 7.5 + .35), o = Math.min(1, n * 1.45) * r;
					o > s && (s = o, c = e.tint * (.82 + t * .22));
				}
			}
			let l = (n * r + a) * 4, u = Math.max(0, Math.min(255, Math.round(c * 255)));
			e[l] = u, e[l + 1] = u, e[l + 2] = u, e[l + 3] = Math.max(0, Math.min(255, Math.round(s * 255)));
		}
	}
	return e;
}
function c(e) {
	return .5;
}
function l(e) {
	let { albedo: t, normal: n } = o(), i = s(), a = [r, r], c = e.createTexture({
		label: "Animal Fur Albedo Detail",
		size: a,
		format: "rgba8unorm-srgb",
		usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING
	});
	e.queue.writeTexture({ texture: c }, t, { bytesPerRow: r * 4 }, a);
	let l = e.createTexture({
		label: "Animal Fur Normal",
		size: a,
		format: "rgba8unorm",
		usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING
	});
	e.queue.writeTexture({ texture: l }, n, { bytesPerRow: r * 4 }, a);
	let u = e.createTexture({
		label: "Animal Fur Card Alpha",
		size: a,
		format: "rgba8unorm-srgb",
		usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING
	});
	e.queue.writeTexture({ texture: u }, i, { bytesPerRow: r * 4 }, a);
	let d = c.createView(), f = l.createView(), p = u.createView(), m = e.createSampler({
		addressModeU: "repeat",
		addressModeV: "repeat",
		magFilter: "linear",
		minFilter: "linear",
		mipmapFilter: "linear"
	}), h = e.createSampler({
		addressModeU: "clamp-to-edge",
		addressModeV: "clamp-to-edge",
		magFilter: "linear",
		minFilter: "linear",
		mipmapFilter: "linear"
	});
	function g(e, t = "fur") {
		let n = e.getMaterial(), r = e;
		t === "fur" ? (n.setRoughness(.86), n.setMetallic(0), n.setAlbedoTexture?.(d), n.setNormalTexture?.(f), n.setNormalStrength?.(.6), n.setTextureSampler?.(m)) : t === "furCard" ? (n.setRoughness(.92), n.setMetallic(0), n.setAlbedoTexture?.(p), n.setTextureSampler?.(h), r.setAlphaCutoff?.(.36), r.setTransparentShadowMode?.("alpha-test", .36)) : (n.setRoughness(.24), n.setMetallic(.06)), r.refreshMaterialBindings?.();
	}
	let _ = /* @__PURE__ */ new Map();
	async function v(t, n) {
		let r = _.get(n);
		if (!r) {
			let t = await fetch(n);
			if (!t.ok) throw Error(`Failed to load texture ${n}: ${t.status}`);
			let i = await createImageBitmap(await t.blob(), {
				premultiplyAlpha: "none",
				colorSpaceConversion: "none"
			});
			try {
				let t = i.width, a = i.height, o = 1 + Math.floor(Math.log2(Math.max(t, a)));
				r = e.createTexture({
					label: `Animal Albedo ${n}`,
					size: [t, a],
					mipLevelCount: o,
					format: "rgba8unorm-srgb",
					usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING
				});
				let s = new OffscreenCanvas(t, a).getContext("2d", { willReadFrequently: !0 });
				if (!s) throw Error("Unable to create 2D context for texture upload");
				for (let n = 0; n < o; n++) {
					let o = Math.max(1, t >> n), c = Math.max(1, a >> n);
					s.clearRect(0, 0, o, c), s.drawImage(i, 0, 0, o, c), e.queue.writeTexture({
						texture: r,
						mipLevel: n
					}, s.getImageData(0, 0, o, c).data, { bytesPerRow: o * 4 }, [o, c]);
				}
				_.set(n, r);
			} finally {
				i.close();
			}
		}
		let i = t.getMaterial(), a = t;
		i.setRoughness(.95), i.setMetallic(0), i.setAlbedoTexture?.(r.createView()), i.setTextureSampler?.(h), a.refreshMaterialBindings?.();
	}
	function y() {
		c.destroy(), l.destroy(), u.destroy();
		for (let e of _.values()) e.destroy();
		_.clear();
	}
	return {
		apply: g,
		applyImageAlbedo: v,
		destroy: y
	};
}
// src/animals/assets/bear-anim-lod0.bin?url&no-inline
var u = "/bear-anim-lod0.bin", d = "/bear-anim-lod1.bin", f = "/bear-anim-lod2.bin", p = "/deer-anim-lod0.bin", m = "/deer-anim-lod1.bin", h = "/deer-anim-lod2.bin", g = "/fox-anim-lod0.bin", _ = "/fox-anim-lod1.bin", v = "/fox-anim-lod2.bin", y = "/hare-anim-lod0.bin", b = "/hare-anim-lod1.bin", x = "/hare-anim-lod2.bin", S = "/wolf-anim-lod0.bin", C = "/wolf-anim-lod1.bin", w = "/wolf-anim-lod2.bin", T = "/bear-albedo.png", E = "/deer-albedo.png", D = "/fox-albedo.png", O = "/hare-albedo.png", k = "/wolf-albedo.png", A = /* #__PURE__ */ Object.assign({
	"./assets/bear-anim-lod0.bin": u,
	"./assets/bear-anim-lod1.bin": d,
	"./assets/bear-anim-lod2.bin": f,
	"./assets/deer-anim-lod0.bin": p,
	"./assets/deer-anim-lod1.bin": m,
	"./assets/deer-anim-lod2.bin": h,
	"./assets/fox-anim-lod0.bin": g,
	"./assets/fox-anim-lod1.bin": _,
	"./assets/fox-anim-lod2.bin": v,
	"./assets/hare-anim-lod0.bin": y,
	"./assets/hare-anim-lod1.bin": b,
	"./assets/hare-anim-lod2.bin": x,
	"./assets/wolf-anim-lod0.bin": S,
	"./assets/wolf-anim-lod1.bin": C,
	"./assets/wolf-anim-lod2.bin": w
}), j = /* #__PURE__ */ Object.assign({
	"./assets/bear-albedo.png": T,
	"./assets/deer-albedo.png": E,
	"./assets/fox-albedo.png": D,
	"./assets/hare-albedo.png": O,
	"./assets/wolf-albedo.png": k
}), M = [
	"idle",
	"walk",
	"run",
	"danger"
], N = /* @__PURE__ */ new Map();
async function P(e, t = "lod0") {
	let n = A[`./assets/${e}-anim-${t}.bin`] ? `./assets/${e}-anim-${t}.bin` : `./assets/${e}-anim-lod0.bin`, r = j[`./assets/${e}-albedo.png`] ?? j[`./assets/${e}-albedo.webp`], i = A[n];
	if (!i || !r) throw Error(`Missing animated animal asset for '${e}' (${n})`);
	let a = N.get(n);
	if (a) return a;
	let o = await fetch(i);
	if (!o.ok) throw Error(`Failed to fetch ${n}: ${o.status}`);
	let s = await o.arrayBuffer(), c = new DataView(s), l = c.getUint32(0, !0);
	if (l !== 0x414e494d) throw Error(`Invalid animated animal binary header: 0x${l.toString(16)}`);
	let u = c.getUint32(4, !0), d = c.getUint32(8, !0), f = c.getUint32(12, !0), p = c.getUint32(16, !0), m = 20, h = new Float32Array(s.slice(m, m + u * 2 * 4));
	m += u * 2 * 4;
	let g = new Uint32Array(s.slice(m, m + d * 4));
	m += d * 4;
	let _ = {}, v = u * 3 * 2, y = u * 3;
	for (let e = 0; e < f; e++) {
		let t = c.getFloat32(m, !0), n = c.getFloat32(m + 4, !0), r = c.getFloat32(m + 8, !0), i = c.getFloat32(m + 12, !0), a = c.getFloat32(m + 16, !0) / 65534, o = c.getFloat32(m + 20, !0) / 65534, s = c.getFloat32(m + 24, !0) / 65534;
		m += 28;
		let l = [];
		for (let e = 0; e < p; e++) {
			let e = m;
			m += v;
			let t = m;
			m += y;
			let d = new Float32Array(u * 3), f = new Float32Array(u * 3);
			for (let l = 0; l < u; l++) {
				let u = l * 3;
				d[u] = n + (c.getInt16(e + u * 2, !0) + 32767) * a, d[u + 1] = r + (c.getInt16(e + (u + 1) * 2, !0) + 32767) * o, d[u + 2] = i + (c.getInt16(e + (u + 2) * 2, !0) + 32767) * s;
				let p = c.getInt8(t + u) / 127, m = c.getInt8(t + u + 1) / 127, h = c.getInt8(t + u + 2) / 127, g = Math.hypot(p, m, h) || 1;
				f[u] = p / g, f[u + 1] = m / g, f[u + 2] = h / g;
			}
			l.push({
				positions: d,
				normals: f
			});
		}
		let d = M[e] ?? "idle";
		_[d] = {
			duration: t,
			frames: l
		};
	}
	let b = {
		kind: e,
		vertexCount: u,
		triangleCount: d / 3,
		uvs: h,
		indices: g,
		clips: _,
		albedoUrl: r
	};
	return N.set(n, b), b;
}
function F(e, t, n, r) {
	let i = t.frames.length;
	if (i === 0) return;
	let a = (n % t.duration + t.duration) % t.duration / t.duration * i, o = Math.floor(a) % i, s = (o + 1) % i, c = a - Math.floor(a), l = t.frames[o].positions, u = t.frames[o].normals, d = t.frames[s].positions, f = t.frames[s].normals;
	for (let t = 0, n = 0, i = 0; t < l.length; t += 3, n += 8, i += 2) {
		e[n] = l[t] + (d[t] - l[t]) * c, e[n + 1] = l[t + 1] + (d[t + 1] - l[t + 1]) * c, e[n + 2] = l[t + 2] + (d[t + 2] - l[t + 2]) * c;
		let a = u[t] + (f[t] - u[t]) * c, o = u[t + 1] + (f[t + 1] - u[t + 1]) * c, s = u[t + 2] + (f[t + 2] - u[t + 2]) * c, p = Math.hypot(a, o, s);
		if (p > 1e-6) {
			let t = 1 / p;
			e[n + 3] = a * t, e[n + 4] = o * t, e[n + 5] = s * t;
		} else e[n + 3] = u[t], e[n + 4] = u[t + 1], e[n + 5] = u[t + 2];
		e[n + 6] = r[i], e[n + 7] = r[i + 1];
	}
}
// src/api/index.ts
var I = "2.0.0";
function L(e, t) {
	let r = n(e), i = (Math.imul(t | 0, 0x9e3779b1) ^ 0x5bf03635) >>> 0, a = () => (i = Math.imul(i, 1664525) + 0x3c6ef35f >>> 0, i / 4294967296), o = r.coats[Math.floor(a() * r.coats.length) % r.coats.length], s = .9 + a() * .2, c = a();
	return {
		kind: r.kind,
		seed: t,
		coat: o,
		scale: s,
		phaseOffset: c
	};
}
export { t as ANIMAL_CATALOG, I as API_VERSION, c as animalFinishUv, l as createAnimalMaterials, L as getAnimalAppearance, n as getAnimalCatalogEntry, P as loadAnimatedAnimal, F as writeLoopedAnimatedVertices };
