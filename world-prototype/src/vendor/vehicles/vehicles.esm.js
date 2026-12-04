//#region src/vehicles/vehicleMaterials.ts
var e = [
	{
		roughness: .27,
		metallic: .16
	},
	{
		roughness: .13,
		metallic: .09
	},
	{
		roughness: .92,
		metallic: 0
	},
	{
		roughness: .63,
		metallic: 0
	},
	{
		roughness: .37,
		metallic: .67
	},
	{
		roughness: .19,
		metallic: 0
	},
	{
		roughness: .23,
		metallic: 0
	},
	{
		roughness: .82,
		metallic: 0
	}
], t = e.length * 3, n = {
	paint: 1,
	glass: 4,
	rubber: 7,
	trim: 10,
	alloy: 13,
	warningBlueA: 15,
	headlamp: 16,
	warningBlueB: 17,
	rearPosition: 18,
	tailLamp: 19,
	warningRedB: 20,
	brakeLamp: 21,
	plain: 22
}, r = .93741, i = .975;
function a(e) {
	return (n[e] + .5) / t;
}
function o(a) {
	let o = [t, 1], s = (e, n) => {
		a.queue.writeTexture({ texture: e }, n, { bytesPerRow: t * 4 }, o);
	}, c = (e, t) => {
		let n = a.createTexture({
			label: e,
			size: o,
			format: "rgba8unorm",
			usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING
		});
		return s(n, t), n;
	}, l = e.flatMap((e) => [
		e,
		e,
		e
	]);
	l[n.brakeLamp] = l[n.tailLamp];
	let u = c("Vozila PBR finishes", Uint8Array.from(l.flatMap(({ roughness: e, metallic: t }) => [
		255,
		Math.round(e / r * 255),
		Math.round(t * 255),
		255
	]))), d = u.createView(), f = new Uint8Array(t * 4);
	for (let e = 3; e < f.length; e += 4) f[e] = 255;
	let p = c("Vozila PBR emissive mask", f), m = p.createView(), h = a.createSampler({
		addressModeU: "repeat",
		magFilter: "linear",
		minFilter: "linear",
		mipmapFilter: "linear"
	}), g = [], _ = [], v = !1, y = !1, b = !1, x = "off", S = 0, C = (e) => e.refreshMaterialBindings?.();
	function w(e, t, n, r, i) {
		let a = e * 4;
		f[a] = Math.round(t * i), f[a + 1] = Math.round(n * i), f[a + 2] = Math.round(r * i);
	}
	function T() {
		let e = 1.12, t = b ? 3 : 0, r = y ? 3.2 : 0, i = Math.max(e, t, r, x === "off" ? 0 : 6.6);
		if (w(n.headlamp, 255, 246, 224, r / i), w(n.tailLamp, 255, 36, 44, r / i), w(n.rearPosition, 255, 4, 9, e / i), w(n.brakeLamp, 255, 8, 12, t / i), w(n.warningBlueA, 25, 117, 255, +(x === "a")), w(n.warningBlueB, 25, 117, 255, +(x === "b")), w(n.warningRedB, 255, 19, 28, +(x === "b")), s(p, f), i !== S) {
			S = i;
			for (let e of g) e.setEmissive(S);
		}
	}
	return T(), {
		apply(e, t = !1, n = !0) {
			let a = e.getMaterial();
			a.setMetallic(n && v ? i : 1), a.setRoughness(r), a.setMetallicRoughnessTexture(d), t && (a.setEmissiveTexture(m), a.setEmissive(S), g.push(a)), a.setTextureSampler(h), n && _.push({
				mesh: e,
				material: a
			}), C(e);
		},
		setReflection(e) {
			for (let { mesh: t, material: n } of _) n.setEmissiveTexture(e), C(t);
		},
		setCovered(e) {
			if (v !== e) {
				v = e;
				for (let { material: e } of _) e.setMetallic(v ? i : 1);
			}
		},
		setLights(e) {
			y !== e && (y = e, T());
		},
		setBrakeLights(e) {
			b !== e && (b = e, T());
		},
		setEmergencyLightPhase(e) {
			x !== e && (x = e, T());
		},
		destroy() {
			u.destroy(), p.destroy();
		}
	};
}
//#endregion
//#region src/vehicles/vehicleGeometry.ts
var s = "#1d2c36", c = (e) => {
	let t = Math.hypot(...e) || 1;
	return [
		e[0] / t,
		e[1] / t,
		e[2] / t
	];
};
function l(e, t, n, r, i, o) {
	let l = () => ({
		positions: [],
		normals: [],
		uvs: [],
		colors: [],
		indices: [],
		skipTangentGeneration: !0
	}), u = /* @__PURE__ */ new Map([["body", [
		0,
		0,
		0
	]]]);
	for (let e of t) u.set(e.id, e.pivot);
	let d = /* @__PURE__ */ new Map();
	for (let e of u.keys()) d.set(e, {
		details: l(),
		paint: l(),
		glass: l()
	});
	let f = (t) => t === e ? "paint" : t === s ? "glass" : "trim";
	function p(e, t, n, r, i) {
		e.positions.push(t[0], t[1], t[2]), e.normals.push(n[0], n[1], n[2]), e.uvs.push(i, .5), e.colors.push(r[0], r[1], r[2], 1);
	}
	function m(t, n, r) {
		let i = d.get(t) ?? d.get("body");
		return r === "glass" ? {
			mesh: i.glass,
			layer: "details"
		} : n === e && r === "paint" ? {
			mesh: i.paint,
			layer: "paint"
		} : {
			mesh: i.details,
			layer: "details"
		};
	}
	return n((e, t, n, i = f(n), o, s = "body") => {
		let [l, d, h] = e, g = d.map((e, t) => e - l[t]), _ = h.map((e, t) => e - l[t]), v = [
			g[1] * _[2] - g[2] * _[1],
			g[2] * _[0] - g[0] * _[2],
			g[0] * _[1] - g[1] * _[0]
		], y = Math.hypot(...v);
		if (y < 1e-7) return;
		let b = v.reduce((e, n, r) => e + n * t[r], 0) < 0, { mesh: x, layer: S } = m(s, n, i), C = u.get(s) ?? [
			0,
			0,
			0
		], w = x.positions.length / 3, T = S === "paint" ? [
			1,
			1,
			1
		] : r(n), E = a(i), D = c(v.map((e) => e / y * (b ? -1 : 1)));
		e.forEach((e, t) => {
			let n = [
				e[0] - C[0],
				e[1] - C[1],
				e[2] - C[2]
			];
			p(x, n, o?.[t] ?? D, T, E);
		});
		for (let t = 1; t < e.length - 1; t++) x.indices.push(w, w + t + +!!b, w + t + +!b);
	}, (e, t, n, o = f(n), s = "body") => {
		let { mesh: c, layer: l } = m(s, n, o), d = u.get(s) ?? [
			0,
			0,
			0
		], h = c.positions.length / 3, g = l === "paint" ? [
			1,
			1,
			1
		] : r(n), _ = a(o);
		for (let n = 0; n < i.positions.length; n += 3) p(c, [
			e[0] + i.positions[n] * t[0] - d[0],
			e[1] + i.positions[n + 1] * t[1] - d[1],
			e[2] + i.positions[n + 2] * t[2] - d[2]
		], i.normals.slice(n, n + 3), g, _);
		for (let e of i.indices) c.indices.push(h + e);
	}, e, o), {
		model: {
			body: d.get("body"),
			parts: t.map((e) => {
				let t = d.get(e.id);
				return {
					...e,
					details: t.details,
					paint: t.paint,
					glass: t.glass
				};
			})
		},
		defaultPaint: e
	};
}
var u = (e, t, n) => e + (t - e) * n, d = (e, t) => [
	e[0] - t[0],
	e[1] - t[1],
	e[2] - t[2]
], f = (e, t) => [
	e[1] * t[2] - e[2] * t[1],
	e[2] * t[0] - e[0] * t[2],
	e[0] * t[1] - e[1] * t[0]
], p = (e, t) => e[0] * t[0] + e[1] * t[1] + e[2] * t[2];
function m(e, t, n) {
	return Array.from({ length: n + 1 }, (r, i) => u(e, t, i / n));
}
function h(e, t, n, r, i, a, o, s) {
	let l = n[n.length - 1], u = r[r.length - 1], m = 1e-4, h = r.map((e) => n.map((a) => {
		let o = c(f(d(t(Math.min(l, a + m), e), t(Math.max(n[0], a - m), e)), d(t(a, Math.min(u, e + m)), t(a, Math.max(r[0], e - m)))));
		return {
			point: t(a, e),
			normal: p(o, i) < 0 ? o.map((e) => -e) : o
		};
	}));
	for (let t = 1; t < r.length; t++) for (let r = 1; r < n.length; r++) {
		let n = [
			h[t - 1][r - 1],
			h[t - 1][r],
			h[t][r],
			h[t][r - 1]
		];
		e(n.map((e) => e.point), i, a, o, n.map((e) => e.normal), s);
	}
}
function g(e, t, n, r = 20) {
	let i = (e, n) => {
		let [r, i, a, o] = t[e];
		return [
			r,
			i + a * Math.sin(n),
			o * Math.cos(n)
		];
	}, a = (e, n) => {
		let [, , r, a] = t[e];
		return c(f(d(i(Math.min(t.length - 1, e + 1), n), i(Math.max(0, e - 1), n)), [
			0,
			r * Math.cos(n),
			-a * Math.sin(n)
		]));
	}, o = m(0, 2 * Math.PI, r);
	for (let r = 1; r < t.length; r++) {
		let s = u(t[r - 1][0], t[r][0], .5);
		for (let t = 1; t < o.length; t++) {
			let c = o[t - 1], l = o[t], [u, d] = n(s, (c + l) / 2);
			e([
				i(r - 1, c),
				i(r, c),
				i(r, l),
				i(r - 1, l)
			], a(r, (c + l) / 2), u, d, [
				a(r - 1, c),
				a(r, c),
				a(r, l),
				a(r - 1, l)
			]);
		}
	}
	for (let [r, a] of [[0, -1], [t.length - 1, 1]]) {
		let [s, c] = n(t[r][0], 0);
		e(o.slice(0, -1).map((e) => i(r, e)), [
			a,
			0,
			0
		], s, c);
	}
}
function _(e, t, n, r, i, a, o = 10) {
	let s = c(d(n, t)), l = c(f(s, Math.abs(s[1]) < .9 ? [
		0,
		1,
		0
	] : [
		1,
		0,
		0
	])), u = c(f(s, l)), p = m(0, 2 * Math.PI, o).map((e) => [
		l[0] * Math.cos(e) + u[0] * Math.sin(e),
		l[1] * Math.cos(e) + u[1] * Math.sin(e),
		l[2] * Math.cos(e) + u[2] * Math.sin(e)
	]), h = (e, t) => [
		e[0] + r * t[0],
		e[1] + r * t[1],
		e[2] + r * t[2]
	];
	for (let r = 1; r < p.length; r++) {
		let o = p[r - 1], s = p[r];
		e([
			h(t, o),
			h(n, o),
			h(n, s),
			h(t, s)
		], o, i, a, [
			o,
			o,
			s,
			s
		]);
	}
	e(p.slice(0, -1).map((e) => h(t, e)), s.map((e) => -e), i, a), e(p.slice(0, -1).map((e) => h(n, e)), s, i, a);
}
//#endregion
//#region src/vehicles/wheels.ts
var v = (e, t) => y(e, t);
function y(e, t, n = !0) {
	let { x: r, side: i, trackZ: a, radius: o, width: s = .235, segments: c = 28, spokes: l = 5, alloyColor: u = "#cfd5d8" } = t, d = "#1e2125", f = "#272a2f", p = "#23282e", m = "#30363c", h = o * .71, g = o * .75, _ = o * .16, v = a - s, y = a - .022, x = a, S = a - .056, C = a - .088, w = [
		[
			h * .94,
			v + .02,
			d,
			"rubber",
			!1
		],
		[
			o * .96,
			v,
			d,
			"rubber",
			!1
		],
		[
			o,
			v + .024,
			d,
			"rubber",
			!1
		],
		[
			o,
			y,
			d,
			"rubber",
			!1
		],
		[
			o * .95,
			x - .004,
			f,
			"rubber",
			!0
		],
		[
			g,
			x,
			f,
			"rubber",
			!0
		],
		[
			g,
			x + .005,
			p,
			"trim",
			!0
		],
		[
			h,
			x + .004,
			u,
			"alloy",
			!0
		],
		[
			h * .96,
			S,
			m,
			"trim",
			!1
		],
		[
			h * .92,
			v + .03,
			m,
			"trim",
			!1
		]
	], T = w.map(([e, t]) => Array.from({ length: c }, (n, a) => {
		let s = a * 2 * Math.PI / c;
		return [
			r + Math.cos(s) * e,
			o + Math.sin(s) * e,
			t * i
		];
	}));
	for (let t = 1; t < T.length; t++) {
		let n = T[t - 1], a = T[t], [, , s, l, u] = w[t];
		for (let d = 0; d < c; d++) {
			let f = (d + 1) % c, p = u ? [
				0,
				0,
				i
			] : [
				n[d][0] + n[f][0] - 2 * r,
				n[d][1] + n[f][1] - 2 * o,
				0
			], m = t === 7 && d === 1 ? "#676d72" : s;
			e([
				n[d],
				n[f],
				a[f],
				a[d]
			], p, m, l);
		}
	}
	let E = h * .74;
	e(Array.from({ length: 18 }, (e, t) => {
		let n = t * 2 * Math.PI / 18;
		return [
			r + Math.cos(n) * E,
			o + Math.sin(n) * E,
			C * i
		];
	}), [
		0,
		0,
		i
	], "#757d82", "alloy"), n && b(e, t);
	let D = (x - .002) * i, O = (x - .016) * i, k = (S + .008) * i;
	for (let t = 0; t < l; t++) {
		let n = t * 2 * Math.PI / l + .2, a = Math.cos(n), s = Math.sin(n), c = -s, d = a, f = (e, t, n) => [
			r + a * e + c * t,
			o + s * e + d * t,
			n
		], m = f(_ * .85, -.014, O), g = f(_ * .85, .016, D), v = f(h * 1.01, .028, D), y = f(h * 1.01, .002, D), b = f(_ * .85, -.014, k), x = f(_ * .85, .016, k), S = f(h * 1.01, .028, k), C = f(h * 1.01, .002, k);
		e([
			m,
			g,
			v,
			y
		], [
			0,
			0,
			i
		], u, "alloy"), e([
			g,
			x,
			S,
			v
		], [
			c,
			d,
			0
		], p, "trim"), e([
			y,
			C,
			b,
			m
		], [
			-c,
			-d,
			0
		], p, "trim"), e([
			f(_ * .9, -.028, O),
			f(_ * .9, -.012, O),
			f(h * 1, -.002, O),
			f(h * 1, -.038, O)
		], [
			0,
			0,
			i
		], p, "trim");
	}
	let ee = Array.from({ length: 14 }, (e, t) => {
		let n = t * 2 * Math.PI / 14;
		return [
			r + Math.cos(n) * _,
			o + Math.sin(n) * _,
			(x - .006) * i
		];
	}), A = Array.from({ length: 14 }, (e, t) => {
		let n = t * 2 * Math.PI / 14;
		return [
			r + Math.cos(n) * _ * .62,
			o + Math.sin(n) * _ * .62,
			(x + .002) * i
		];
	});
	for (let t = 0; t < 14; t++) {
		let n = (t + 1) % 14;
		e([
			ee[t],
			ee[n],
			A[n],
			A[t]
		], [
			0,
			0,
			i
		], u, "alloy");
	}
	e(A, [
		0,
		0,
		i
	], "#24292e", "trim");
}
function b(e, { x: t, side: n, trackZ: r, radius: i }) {
	let a = i * .71 * .74, o = r - .088, s = "#9c2e2b", c = Math.PI * .72, l = Math.PI * 1.15, u = a * .62, d = a * 1.03, f = (o + .004) * n, p = (o + .028) * n, m = (e, n) => [[
		t + Math.cos(c) * e,
		i + Math.sin(c) * e,
		n
	], [
		t + Math.cos(l) * e,
		i + Math.sin(l) * e,
		n
	]], [h, g] = m(u, p), [_, v] = m(d, p), [y, b] = m(u, f), [x, S] = m(d, f);
	e([
		h,
		_,
		v,
		g
	], [
		0,
		0,
		n
	], s, "trim"), e([
		_,
		x,
		S,
		v
	], [
		-1,
		.2,
		0
	], s, "trim");
}
//#endregion
//#region src/vehicles/vehicleLettering.ts
function x(e, t, n, r, i, a, o) {
	return Array.from({ length: o + 1 }, (s, c) => {
		let l = i + (a - i) * c / o;
		return [e + n * Math.cos(l), t + r * Math.sin(l)];
	});
}
var S = Math.PI, C = x(.35, .5, .25, .414, .22 * S, 1.78 * S, 14), w = [
	[.1, .913],
	...x(.3, .706, .21, .207, S / 2, -S / 2, 9),
	[.1, .499]
], T = [[.1, .06], [.1, .913]], E = {
	" ": [.32],
	A: [
		.69,
		[
			[.09, .035],
			[.345, .926],
			[.6, .035]
		],
		[[.173, .32], [.517, .32]]
	],
	B: [
		.64,
		T,
		w,
		[
			[.1, .499],
			...x(.302, .29, .247, .209, S / 2, -S / 2, 10),
			[.1, .081]
		]
	],
	C: [.66, C],
	E: [
		.59,
		[
			[.535, .913],
			[.1, .913],
			[.1, .083],
			[.535, .083]
		],
		[[.1, .498], [.484, .498]]
	],
	F: [
		.58,
		[
			[.525, .913],
			[.1, .913],
			[.1, .06]
		],
		[[.1, .498], [.47, .498]]
	],
	I: [
		.27,
		[[.135, .083], [.135, .913]],
		[[.051, .913], [.219, .913]],
		[[.051, .083], [.219, .083]]
	],
	L: [.57, [
		[.1, .913],
		[.1, .083],
		[.52, .083]
	]],
	M: [.81, [
		[.1, .06],
		[.1, .913],
		[.405, .393],
		[.71, .913],
		[.71, .06]
	]],
	N: [.7, [
		[.1, .06],
		[.1, .913],
		[.6, .085],
		[.6, .936]
	]],
	O: [.73, x(.365, .5, .267, .414, 0, 2 * S, 20)],
	P: [
		.6,
		T,
		w
	],
	R: [
		.64,
		T,
		w,
		[[.296, .495], [.554, .066]]
	],
	S: [.63, [
		[.535, .832],
		[.45, .893],
		[.33, .921],
		[.211, .899],
		[.122, .828],
		[.098, .729],
		[.13, .638],
		[.213, .568],
		[.415, .475],
		[.505, .399],
		[.537, .298],
		[.512, .197],
		[.427, .118],
		[.301, .083],
		[.175, .108],
		[.081, .167]
	]],
	U: [.68, [
		[.103, .913],
		...x(.34, .287, .237, .205, S, 2 * S, 12),
		[.577, .913]
	]]
};
function D(e) {
	let t = (e, t) => {
		let n = Math.hypot(t[0] - e[0], t[1] - e[1]);
		return [(e[1] - t[1]) / n, (t[0] - e[0]) / n];
	}, n = e.length - 1, r = Math.hypot(e[0][0] - e[n][0], e[0][1] - e[n][1]) < 1e-5;
	return e.map(([i, a], o) => {
		let s = o === 0 ? r ? e[n - 1] : void 0 : e[o - 1], c = o === n ? r ? e[1] : void 0 : e[o + 1], l = s ? t(s, [i, a]) : t([i, a], c), u = c ? t([i, a], c) : l, d = Math.hypot(l[0] + u[0], l[1] + u[1]) || 1, f = (l[0] + u[0]) / d, p = (l[1] + u[1]) / d, m = .075 / Math.max(.59, f * u[0] + p * u[1]);
		return [[i + f * m, a + p * m], [i - f * m, a - p * m]];
	});
}
function O(e, t, n) {
	let r = Array.from(t.normalize("NFC"), (e) => {
		let t = E[e];
		if (!t) throw Error("Missing vehicle lettering glyph: " + e);
		return t;
	}), i = .064, a = r.reduce((e, [t]) => e + t + i, -.064), o = n.width / a, s = -n.width / 2;
	for (let [t, ...a] of r) {
		for (let t of a) {
			let r = D(t).map((e) => e.map(([e, t]) => n.point(s + e * o, t * n.height)));
			for (let t = 1; t < r.length; t++) {
				let [i, a] = r[t - 1], [o, s] = r[t];
				e([
					i,
					a,
					s,
					o
				], n.outward, n.color, "plain", void 0, n.part);
			}
		}
		s += (t + i) * o;
	}
}
//#endregion
//#region src/vehicles/panelFinishes.ts
var k = 1e-10;
function ee(e) {
	let [t, ...n] = e;
	return n.reduce((e, r, i) => {
		let a = n[i + 1];
		return a ? e + (r[0] - t[0]) * (a[1] - t[1]) - (r[1] - t[1]) * (a[0] - t[0]) : e;
	}, 0);
}
function A(e) {
	return [
		Math.min(...e.map(([e]) => e)),
		Math.min(...e.map(([, e]) => e)),
		Math.max(...e.map(([e]) => e)),
		Math.max(...e.map(([, e]) => e))
	];
}
function j(e, t) {
	return e[0] < t[2] && t[0] < e[2] && e[1] < t[3] && t[1] < e[3];
}
function te(e, t, n) {
	return [
		e[0] + (t[0] - e[0]) * n,
		e[1] + (t[1] - e[1]) * n,
		e[2] + (t[2] - e[2]) * n
	];
}
function M(e, t = 0) {
	let n = (e) => [e[(t + 1) % 3], e[(t + 2) % 3]], r = [], i = [], a = (...e) => {
		r.push(e);
	};
	function o(e = 0) {
		return (t, r, a, o) => {
			let s = t.map(n), c = ee(s);
			Math.abs(c) <= k || (c < 0 && s.reverse(), i.push({
				points: s,
				bounds: A(s),
				color: a,
				finish: o,
				order: e
			}));
		};
	}
	function s() {
		i.sort((e, t) => t.order - e.order);
		for (let [t, a, o, s, c, l] of r) {
			let r = A(t.map(n)), u = i.filter((e) => j(r, e.bounds));
			if (!u.length) {
				e(t, a, o, s, c, l);
				continue;
			}
			let d = (t, r, i) => {
				let o = t.map((e) => n(e.position)), s = t.filter((e, t) => {
					let n = o[(t + o.length - 1) % o.length], r = o[(t + 1) % o.length];
					return Math.abs(ee([
						n,
						o[t],
						r
					])) > k;
				});
				s.length < 3 || e(s.map((e) => e.position), a, r, i, c ? s.map((e) => e.normal) : void 0, l);
			};
			for (let e = 1; e < t.length - 1; e++) {
				let r = [[
					0,
					e,
					e + 1
				].map((e) => ({
					position: t[e],
					normal: c?.[e]
				}))];
				for (let e of u) {
					let t = [];
					for (let i of r) {
						if (!j(A(i.map((e) => n(e.position))), e.bounds)) {
							t.push(i);
							continue;
						}
						let r = [], a = i;
						for (let t = 0; t < e.points.length && a.length >= 3; t++) {
							let i = e.points[t], o = e.points[(t + 1) % e.points.length], s = (e) => {
								let [t, r] = n(e.position), a = (o[0] - i[0]) * (r - i[1]) - (o[1] - i[1]) * (t - i[0]);
								return Math.abs(a) <= k ? 0 : a;
							}, c = [], l = [], u = a[a.length - 1], d = s(u);
							for (let e of a) {
								let t = s(e);
								if (d * t < 0) {
									let n = d / (d - t), r = {
										position: te(u.position, e.position, n),
										normal: u.normal && e.normal ? te(u.normal, e.normal, n) : void 0
									};
									c.push(r), l.push(r);
								}
								t >= 0 && c.push(e), t <= 0 && l.push(e), u = e, d = t;
							}
							l.length >= 3 && r.push(l), a = c;
						}
						if (a.length < 3 || Math.abs(ee(a.map((e) => n(e.position)))) <= k) {
							t.push(i);
							continue;
						}
						d(a, e.color, e.finish), t.push(...r);
					}
					if (r = t, !r.length) break;
				}
				for (let e of r) d(e, o, s);
			}
		}
	}
	return {
		skin: a,
		add: o,
		draw: s
	};
}
//#endregion
//#region src/vehicles/emergencyLights.ts
function ne(e) {
	if (!Number.isFinite(e) || e < 0) return "off";
	let t = e % 1.2;
	return t < .21 ? "a" : t >= .6 && t < .81 ? "b" : "off";
}
function re(e, t, n, r) {
	let [i, a, o] = t, [s, c, l] = n, u = Math.min(.06, l * .08), d = (l - u) / 2, f = (l + u) / 4;
	e([
		i,
		a,
		o - f
	], [
		s,
		c,
		d
	], r, "warningBlueA"), e([
		i,
		a,
		o + f
	], [
		s,
		c,
		d
	], r, "warningBlueB");
}
//#endregion
//#region src/vehicles/commercialShape.ts
var N = (e, t, n) => e + (t - e) * n, P = (e) => {
	let t = Math.hypot(...e) || 1;
	return [
		e[0] / t,
		e[1] / t,
		e[2] / t
	];
};
function F(e, t) {
	let n = Math.imul(e | 0, 374761393) + Math.imul(t | 0, 668265263) | 0;
	return n = Math.imul(n ^ n >>> 13, 1274126177), ((n ^ n >>> 16) >>> 0) / 4294967296;
}
var I = {
	bus: [
		"#247f7e",
		"#2b5c8f",
		"#b64238",
		"#d68c2d",
		"#3c6e55"
	],
	tractor: [
		"#b44337",
		"#234a73",
		"#e2e1da",
		"#2b323a",
		"#3a6654"
	],
	trailer: [
		"#e3e1d9",
		"#cfd5da",
		"#d9d2c4",
		"#2c4b6e",
		"#a83d36"
	],
	van: [
		"#dde3e5",
		"#31495c",
		"#9d3e37",
		"#66745e",
		"#c5a777"
	]
}, L = "#161a20", R = "#242a31", ie = "#20252b", ae = "#2f4e68", oe = "#1d2c36", z = "#c6ced2", se = "#e6e5dc";
function ce(e, t) {
	let n = I[e];
	return t === 1 ? n[0] : n[Math.floor(F(t, e.charCodeAt(0) * 31) * n.length)];
}
function B(e) {
	return e === "bus" ? [{
		id: "doorFR",
		label: "Front Bus Door",
		group: "doors",
		pivot: [
			4.25,
			1.5,
			1.24
		],
		axis: [
			0,
			1,
			0
		],
		maxAngle: 1.15
	}, {
		id: "doorRR",
		label: "Middle Bus Door",
		group: "doors",
		pivot: [
			.25,
			1.5,
			1.24
		],
		axis: [
			0,
			1,
			0
		],
		maxAngle: 1.15
	}] : e === "tractor" ? [{
		id: "doorFL",
		label: "Driver Cab Door",
		group: "doors",
		pivot: [
			2.72,
			1.8,
			-1.23
		],
		axis: [
			0,
			1,
			0
		],
		maxAngle: -1.1
	}, {
		id: "doorFR",
		label: "Passenger Cab Door",
		group: "doors",
		pivot: [
			2.72,
			1.8,
			1.23
		],
		axis: [
			0,
			1,
			0
		],
		maxAngle: 1.1
	}] : e === "van" ? [
		{
			id: "doorFL",
			label: "Driver Cab Door",
			group: "doors",
			pivot: [
				1.16,
				1.28,
				-.99
			],
			axis: [
				0,
				1,
				0
			],
			maxAngle: -1.1
		},
		{
			id: "doorFR",
			label: "Passenger Cab Door",
			group: "doors",
			pivot: [
				1.16,
				1.28,
				.99
			],
			axis: [
				0,
				1,
				0
			],
			maxAngle: 1.1
		},
		{
			id: "trunk",
			label: "Left Cargo Door",
			group: "trunk",
			pivot: [
				-2.55,
				1.32,
				-.842
			],
			axis: [
				0,
				1,
				0
			],
			maxAngle: -1.82
		},
		{
			id: "doorRR",
			label: "Right Cargo Door",
			group: "trunk",
			pivot: [
				-2.55,
				1.32,
				.842
			],
			axis: [
				0,
				1,
				0
			],
			maxAngle: 1.82
		}
	] : [{
		id: "trunk",
		label: "Rear Cargo Door (L)",
		group: "trunk",
		pivot: [
			-5.56,
			2.55,
			-1.24
		],
		axis: [
			0,
			1,
			0
		],
		maxAngle: -2.1
	}, {
		id: "doorRR",
		label: "Rear Cargo Door (R)",
		group: "trunk",
		pivot: [
			-5.56,
			2.55,
			1.24
		],
		axis: [
			0,
			1,
			0
		],
		maxAngle: 2.1
	}];
}
function V(e, t, n, r, i) {
	let a = .42, o = 1.48, s = F(r, 11) > .5 ? "#e9b64b" : z;
	t([
		0,
		.47,
		0
	], [
		10.6,
		.12,
		2.38
	], ie, "trim", "body");
	for (let e = 0; e < 8; e++) {
		let n = -4.35 + e * 1.05;
		for (let r of [-1, 1]) r > 0 && (e === 4 || e === 7) || (t([
			n,
			.76,
			r * .8
		], [
			.46,
			.12,
			.72
		], ae, "trim", "body"), t([
			n - .19,
			1.1,
			r * .8
		], [
			.1,
			.58,
			.72
		], ae, "trim", "body"));
	}
	t([
		4.72,
		1.1,
		-.58
	], [
		.55,
		.46,
		1.05
	], R, "trim", "body"), t([
		4.22,
		1.1,
		-.62
	], [
		.12,
		.58,
		.48
	], ae, "trim", "body"), t([
		4.5,
		1.38,
		-.62
	], [
		.06,
		.34,
		.34
	], "#444c56", "trim", "body"), t([
		0,
		2.99,
		0
	], [
		10.45,
		.12,
		2.26
	], se, "plain", "body"), t([
		.2,
		3.17,
		0
	], [
		5.8,
		.24,
		1.66
	], "#d2d7da", "plain", "body"), t([
		.2,
		3.18,
		0
	], [
		5.5,
		.14,
		1.72
	], R, "trim", "body");
	let c = [-3.15, 3.15];
	for (let r of [-1, 1]) {
		let s = r * 1.24, l = r * 1.17, u = r > 0 ? [[
			-.45,
			.25,
			"doorRR"
		], [
			3.55,
			4.25,
			"doorFR"
		]] : [], d = [
			-5.25,
			-3.72,
			-2.58,
			-.45,
			.25,
			2.58,
			3.55,
			4.25,
			5.25
		];
		for (let i = 1; i < d.length; i++) {
			let f = d[i - 1], p = d[i], m = (f + p) * .5, h = c.some((e) => Math.abs(m - e) < .5800000000000001), g = u.find(([e, t]) => m > e && m < t);
			if (g) {
				let i = g[2];
				e([
					[
						f,
						.48,
						s
					],
					[
						p,
						.48,
						s
					],
					[
						p,
						1.33,
						s
					],
					[
						f,
						1.33,
						s
					]
				], [
					0,
					0,
					r
				], n, "paint", void 0, i), e([
					[
						f,
						1.33,
						s
					],
					[
						p,
						1.33,
						s
					],
					[
						p,
						2.86,
						s
					],
					[
						f,
						2.86,
						s
					]
				], [
					0,
					0,
					r
				], oe, "glass", void 0, i), t([
					f + .02,
					1.73,
					s - r * .015
				], [
					.04,
					2.4,
					.04
				], L, "trim", i), t([
					p - .02,
					1.73,
					s - r * .015
				], [
					.04,
					2.4,
					.04
				], L, "trim", i);
				continue;
			}
			let _ = h ? 1.08 : a;
			h || e([
				[
					f,
					_,
					s
				],
				[
					p,
					_,
					s
				],
				[
					p,
					_ + .26,
					s
				],
				[
					f,
					_ + .26,
					s
				]
			], [
				0,
				0,
				r
			], L, "trim", void 0, "body");
			let v = h ? _ : _ + .26;
			e([
				[
					f,
					v,
					s
				],
				[
					p,
					v,
					s
				],
				[
					p,
					1.3399999999999999,
					s
				],
				[
					f,
					1.3399999999999999,
					s
				]
			], [
				0,
				0,
				r
			], n, "paint", void 0, "body"), e([
				[
					f,
					1.3399999999999999,
					s
				],
				[
					p,
					1.3399999999999999,
					s
				],
				[
					p,
					o,
					s
				],
				[
					f,
					o,
					s
				]
			], [
				0,
				0,
				r
			], se, "plain", void 0, "body"), e([
				[
					f,
					a,
					l
				],
				[
					f,
					o,
					l
				],
				[
					p,
					o,
					l
				],
				[
					p,
					a,
					l
				]
			], [
				0,
				0,
				-r
			], ie, "trim", void 0, "body"), e([
				[
					f,
					o,
					s
				],
				[
					p,
					o,
					s
				],
				[
					p,
					2.88,
					s
				],
				[
					f,
					2.88,
					s
				]
			], [
				0,
				0,
				r
			], oe, "glass", void 0, "body"), t([
				f,
				(4.52 - .16) * .5,
				s - r * .015
			], [
				.07,
				1.4,
				.04
			], L, "trim", "body");
		}
		t([
			0,
			2.96,
			s - r * .025
		], [
			10.52,
			.18,
			.06
		], se, "plain", "body");
		for (let n of c) t([
			n,
			1.1,
			s - r * .02
		], [
			1.18,
			.08,
			.06
		], L, "trim", "body"), i((t, n, r, i, a) => e(t, n, r, i, a, "body"), {
			x: n,
			side: r,
			trackZ: 1.2,
			radius: .48,
			width: .28,
			segments: 24,
			spokes: 6
		}, n > 0);
		t([
			5.25,
			2.24,
			r * 1.3599999999999999
		], [
			.44,
			.05,
			.24
		], L, "trim", "body"), t([
			5.46,
			2.08,
			r * 1.48
		], [
			.16,
			.36,
			.11
		], L, "trim", "body");
	}
	t([
		5.36,
		.63,
		0
	], [
		.22,
		.34,
		2.44
	], L, "trim", "body"), t([
		5.36,
		1.06,
		0
	], [
		.22,
		.52,
		2.46
	], n, "paint", "body"), t([
		5.38,
		.88,
		0
	], [
		.22,
		.12,
		1.35
	], L, "trim", "body");
	for (let e of [-1, 1]) t([
		5.46,
		.94,
		e * .9
	], [
		.06,
		.16,
		.44
	], L, "trim", "body"), t([
		5.48,
		.92,
		e * .9
	], [
		.04,
		.08,
		.38
	], "#f8f4e8", "headlamp", "body");
	e([
		[
			5.44,
			1.32,
			-1.16
		],
		[
			5.44,
			1.32,
			1.16
		],
		[
			5.26,
			2.68,
			1.12
		],
		[
			5.26,
			2.68,
			-1.12
		]
	], [
		1,
		.1,
		0
	], oe, "glass", void 0, "body");
	for (let t of [-1, 1]) e([
		[
			5.44,
			1.32,
			t * 1.16
		],
		[
			5.42,
			1.32,
			t * 1.25
		],
		[
			5.26,
			2.68,
			t * 1.25
		],
		[
			5.26,
			2.68,
			t * 1.12
		]
	], [
		1,
		0,
		0
	], L, "trim");
	t([
		5.26,
		2.84,
		0
	], [
		.18,
		.34,
		2.34
	], L, "trim", "body"), t([
		5.36,
		2.83,
		0
	], [
		.04,
		.16,
		1.56
	], s, "headlamp", "body");
	let l = 2.68;
	t([
		-5.36,
		.63,
		0
	], [
		.22,
		.34,
		2.44
	], L, "trim", "body"), t([
		-5.36,
		1.24,
		0
	], [
		.22,
		.88,
		2.46
	], n, "paint", "body"), t([
		-5.36,
		2.86,
		0
	], [
		.22,
		.34,
		2.36
	], se, "plain", "body"), e([
		[
			-5.44,
			1.68,
			1.12
		],
		[
			-5.44,
			1.68,
			-1.12
		],
		[
			-5.44,
			l,
			-1.12
		],
		[
			-5.44,
			l,
			1.12
		]
	], [
		-1,
		0,
		0
	], oe, "glass", void 0, "body");
	for (let e of [-1, 1]) t([
		-5.46,
		1.26,
		e * 1.05
	], [
		.06,
		.68,
		.22
	], L, "trim", "body"), t([
		-5.48,
		1.1,
		e * 1.05
	], [
		.04,
		.21,
		.12
	], "#b81d2a", "rearPosition"), t([
		-5.48,
		1.385,
		e * 1.05
	], [
		.04,
		.26,
		.12
	], "#701824", "brakeLamp");
	t([
		-5.453,
		2.6430000000000002,
		0
	], [
		.032,
		.057,
		.45
	], L, "trim"), t([
		-5.474,
		2.6430000000000002,
		0
	], [
		.018,
		.033,
		.38
	], "#701824", "brakeLamp");
}
function H(e, t, n, r, i) {
	let a = F(r, 23) > .4 ? z : "#475058";
	t([
		-.25,
		.82,
		0
	], [
		6.4,
		.34,
		1.48
	], R, "trim", "body"), t([
		-2.2,
		1.1,
		0
	], [
		.95,
		.18,
		1.38
	], "#3a4046", "alloy", "body"), t([
		-2.9,
		1.08,
		0
	], [
		1.4,
		.12,
		2.36
	], L, "trim", "body");
	for (let e of [-1, 1]) t([
		-.3,
		.88,
		e * .88
	], [
		1.9,
		.54,
		.68
	], "#8c969c", "alloy", "body"), t([
		-.3,
		.88,
		e * .9
	], [
		.08,
		.58,
		.7
	], L, "trim", "body"), t([
		.2,
		.88,
		e * .9
	], [
		.08,
		.58,
		.7
	], L, "trim", "body");
	t([
		1.35,
		1.56,
		0
	], [
		2.4,
		.12,
		2.2
	], ie, "trim", "body"), t([
		2.35,
		2.02,
		0
	], [
		.62,
		.44,
		2.15
	], R, "trim", "body"), t([
		2.06,
		2.26,
		-.58
	], [
		.07,
		.36,
		.36
	], "#464f58", "trim", "body");
	for (let e of [-1, 1]) t([
		1.45,
		2.04,
		e * .58
	], [
		.46,
		.16,
		.5
	], ae, "trim", "body"), t([
		1.22,
		2.42,
		e * .58
	], [
		.14,
		.66,
		.48
	], ae, "trim", "body");
	t([
		.12,
		2.32,
		0
	], [
		.24,
		2.38,
		2.42
	], n, "paint", "body"), t([
		1.45,
		3.44,
		0
	], [
		2.68,
		.18,
		2.34
	], n, "paint", "body"), e([
		[
			.12,
			3.52,
			-1.14
		],
		[
			.12,
			3.52,
			1.14
		],
		[
			.12,
			4.02,
			1.06
		],
		[
			.12,
			4.02,
			-1.06
		]
	], [
		-1,
		0,
		0
	], n, "paint", void 0, "body"), e([
		[
			.12,
			4.02,
			-1.06
		],
		[
			.12,
			4.02,
			1.06
		],
		[
			2.35,
			3.54,
			1.08
		],
		[
			2.35,
			3.54,
			-1.08
		]
	], [
		.2,
		1,
		0
	], n, "paint", void 0, "body");
	for (let r of [-1, 1]) {
		let a = r * 1.22;
		t([
			.74,
			2.32,
			a - r * .05
		], [
			1.08,
			2.36,
			.1
		], n, "paint", "body"), t([
			2,
			.88,
			r * 1.14
		], [
			.74,
			.16,
			.26
		], L, "trim", "body"), t([
			2,
			1.16,
			r * 1.16
		], [
			.74,
			.12,
			.22
		], "#8f989e", "alloy", "body");
		let o = r < 0 ? "doorFL" : "doorFR";
		t([
			2,
			1.84,
			a - r * .04
		], [
			1.4,
			1.06,
			.08
		], n, "paint", o), t([
			2,
			3.32,
			a - r * .04
		], [
			1.4,
			.16,
			.08
		], n, "paint", o), t([
			1.34,
			2.8,
			a - r * .04
		], [
			.1,
			.94,
			.08
		], L, "trim", o), t([
			2.66,
			2.8,
			a - r * .04
		], [
			.1,
			.94,
			.08
		], L, "trim", o), e([
			[
				1.38,
				2.36,
				a
			],
			[
				2.62,
				2.36,
				a
			],
			[
				2.62,
				3.24,
				a
			],
			[
				1.38,
				3.24,
				a
			]
		], [
			0,
			0,
			r
		], oe, "glass", void 0, o), t([
			1.48,
			2.1,
			a + r * .02
		], [
			.22,
			.055,
			.04
		], L, "trim", o), t([
			2.58,
			2.76,
			r * 1.38
		], [
			.12,
			.06,
			.34
		], L, "trim", o), t([
			2.62,
			2.66,
			r * 1.54
		], [
			.18,
			.56,
			.12
		], L, "trim", o);
		for (let t of [-2.9, 1.98]) i((t, n, r, i, a) => e(t, n, r, i, a, "body"), {
			x: t,
			side: r,
			trackZ: 1.18,
			radius: .52,
			width: .32,
			segments: 24,
			spokes: 6
		}, t > 0);
	}
	t([
		2.98,
		1.56,
		0
	], [
		.48,
		1.56,
		2.38
	], n, "paint", "body"), t([
		3.11,
		.86,
		0
	], [
		.32,
		.38,
		2.42
	], L, "trim", "body"), t([
		3.24,
		1.72,
		0
	], [
		.06,
		1.18,
		1.62
	], L, "trim", "body");
	for (let e = 0; e < 5; e++) {
		let n = 1.24 + e * .22, r = N(1.36, 1.58, e / 4);
		t([
			3.27,
			n,
			0
		], [
			.05,
			.065,
			r
		], a, "alloy", "body");
	}
	for (let e of [-1, 1]) t([
		3.24,
		1,
		e * .94
	], [
		.08,
		.22,
		.44
	], L, "trim", "body"), t([
		3.27,
		.98,
		e * .94
	], [
		.04,
		.11,
		.38
	], "#f8f4e8", "headlamp", "body"), t([
		-3.42,
		.88,
		e * .84
	], [
		.08,
		.18,
		.36
	], L, "trim"), t([
		-3.464,
		.88,
		e * .924
	], [
		.024,
		.1,
		.127
	], "#b81d2a", "rearPosition"), t([
		-3.464,
		.88,
		e * .747
	], [
		.024,
		.1,
		.155
	], "#701824", "brakeLamp");
	e([
		[
			3.16,
			2.34,
			-1.12
		],
		[
			3.16,
			2.34,
			1.12
		],
		[
			2.82,
			3.3,
			1.08
		],
		[
			2.82,
			3.3,
			-1.08
		]
	], [
		1,
		.25,
		0
	], oe, "glass", void 0, "body"), t([
		2.92,
		3.36,
		0
	], [
		.32,
		.16,
		2.28
	], L, "trim", "body");
}
function le(e, t, n, r, i) {
	let a = F(r, 41) > .5 ? "#e5b842" : "#2b5c8f";
	t([
		0,
		1.22,
		0
	], [
		11.08,
		.16,
		2.46
	], "#5e656a", "alloy", "body"), t([
		5.5,
		2.63,
		0
	], [
		.12,
		2.78,
		2.52
	], n, "paint", "body"), t([
		-.054,
		3.96,
		0
	], [
		10.988,
		.12,
		2.52
	], n, "paint", "body");
	for (let r of [-1, 1]) {
		t([
			0,
			2.6,
			r * 1.22
		], [
			11,
			2.7,
			.08
		], n, "paint", "body"), t([
			0,
			1.38,
			r * 1.265
		], [
			11.08,
			.12,
			.02
		], a, "plain", "body");
		for (let e = 0; e < 9; e++) t([
			-4.8 + e * 1.2,
			2.6,
			r * 1.265
		], [
			.05,
			2.66,
			.02
		], "#b8bec2", "alloy", "body");
		t([
			.45,
			.82,
			r * 1.18
		], [
			3.5,
			.44,
			.08
		], "#cfd4d8", "plain", "body");
		for (let e of [
			-4.6,
			-.8,
			3.6
		]) t([
			e,
			1.18,
			r * 1.26
		], [
			.16,
			.08,
			.04
		], "#f0b443", "headlamp", "body");
		for (let t of [
			-3.98,
			-2.76,
			-1.54
		]) i((t, n, r, i, a) => e(t, n, r, i, a, "body"), {
			x: t,
			side: r,
			trackZ: 1.18,
			radius: .49,
			width: .3,
			segments: 24,
			spokes: 6
		}, !1);
	}
	t([
		-2.2,
		.84,
		0
	], [
		6.5,
		.4,
		1.62
	], R, "trim", "body"), t([
		2.6,
		.56,
		0
	], [
		.34,
		1.08,
		1.5
	], "#3b4248", "trim", "body"), t([
		-5.66,
		.64,
		0
	], [
		.16,
		.16,
		2.48
	], "#aeb5b8", "alloy", "body");
	for (let e of [-1, 1]) t([
		-5.68,
		.92,
		e * .96
	], [
		.08,
		.2,
		.46
	], L, "trim", "body"), t([
		-5.708,
		.92,
		e * 1.061
	], [
		.04,
		.11,
		.164
	], "#b81d2a", "rearPosition"), t([
		-5.708,
		.92,
		e * .872
	], [
		.04,
		.11,
		.176
	], "#701824", "brakeLamp");
	t([
		-5.6,
		3.956,
		0
	], [
		.05,
		.054,
		.41
	], "#701824", "brakeLamp");
	for (let [e, r] of [[-1, "trunk"], [1, "doorRR"]]) t([
		-5.56,
		2.58,
		e * .62
	], [
		.08,
		2.66,
		1.2
	], n, "paint", r), t([
		-5.61,
		2.58,
		e * .32
	], [
		.04,
		2.46,
		.04
	], z, "alloy", r), t([
		-5.61,
		2.58,
		e * .92
	], [
		.04,
		2.46,
		.04
	], z, "alloy", r);
}
function ue(e, t, n, r = !1, i = v) {
	let a = -2.55, o = 2.16, s = .99, c = .44, l = .92, u = 1.26, d = 2.04, f = 1.67, p = .73, m = .22, h = 1.16, g = .43, _ = [-1.58, 1.62], y = [
		0,
		1,
		0
	], b = [
		1,
		0,
		0
	], x = [
		-1,
		0,
		0
	], S = (e, t, n) => Array.from({ length: n + 1 }, (r, i) => N(e, t, i / n)), C = [
		-1,
		-.97,
		-.92,
		-.8,
		-.65,
		-.5,
		-.25,
		0,
		.25,
		.5,
		.65,
		.8,
		.92,
		.97,
		1
	];
	function w(t, n, r, i, a, o, s, c = e) {
		let l = r.map((e) => n.map((a) => {
			let o = 1e-4, s = t(Math.max(n[0], a - o), e), c = t(Math.min(n[n.length - 1], a + o), e), l = t(a, Math.max(r[0], e - o)), u = t(a, Math.min(r[r.length - 1], e + o)), [d, f, p] = c.map((e, t) => e - s[t]), [m, h, g] = u.map((e, t) => e - l[t]), _ = P([
				f * g - p * h,
				p * m - d * g,
				d * h - f * m
			]);
			return _[0] * i[0] + _[1] * i[1] + _[2] * i[2] < 0 && (_[0] = -_[0], _[1] = -_[1], _[2] = -_[2]), {
				position: t(a, e),
				normal: _
			};
		}));
		for (let e = 1; e < r.length; e++) for (let t = 1; t < n.length; t++) {
			let n = [
				l[e - 1][t - 1],
				l[e - 1][t],
				l[e][t],
				l[e][t - 1]
			];
			c(n.map((e) => e.position), i, a, o, n.map((e) => e.normal), s);
		}
	}
	let T = (e) => Math.sqrt(Math.max(0, 1 - e * e));
	function E(e, t) {
		let n = Math.max(0, (t - u) / .78), r = Math.max(0, (u - t) / .8200000000000001), i = .073 * Math.max(0, 1 - (e - a) / .46) ** 2;
		return s - .135 * n ** 1.5 - .048 * r ** 2 - i;
	}
	let D = (e, t) => [
		N(f + .14 * (1 - e * e), p + .16 * (1 - e * e), t),
		N(u + .026 * (1 - e * e), d + .13 * T(e), t),
		N(s, .855, t ** 1.5) * e
	], k = (e, t) => {
		let n = 1 - e ** 4, r = N(c, 1.01 + .12 * n, t);
		return [
			o + (.25 + .18 * Math.sin(Math.PI * t * .83)) * n,
			r,
			E(o, r) * e
		];
	}, ee = (e, t) => {
		let n = D(e, 0), r = k(e, 1);
		return [
			N(n[0], r[0], t),
			N(n[1], r[1], t) + .055 * Math.sin(Math.PI * t) * (1 - .3 * e ** 2),
			N(n[2], r[2], t)
		];
	}, A = M(e, 1), j = M(e);
	w(ee, C, S(0, 1, 7), y, n, "paint", void 0, A.skin), w(k, C, S(0, 1, 9), b, n, "paint", void 0, j.skin);
	function te(e) {
		if (!r) return 0;
		let t = Math.max(0, Math.min(1, (e + .48) / 1.07));
		return .34 * (1 - t * t * (3 - 2 * t));
	}
	let ne = (e, t) => {
		let n = D(e, 1), r = N(-2.5629999999999997 + .1 * (1 - e * e), n[0], t);
		return [
			r,
			n[1] + te(r),
			E(r, d) * e
		];
	}, F = [
		-2.5629999999999997,
		a,
		-2.46,
		-2.37,
		-2.28,
		-2.18,
		-2.09,
		-1.65,
		-1.1,
		-.48,
		-.21,
		.055,
		.322,
		.58
	];
	w(ne, C, r ? [
		...F,
		.59,
		p
	].map((e) => (e - F[0]) / (p - F[0])) : [
		0,
		.08,
		.38,
		.72,
		1
	], y, n, "paint");
	let I = (e, t) => {
		let n = ne(e, 0);
		return [
			N(a, n[0], t),
			N(2.015, n[1], t),
			n[2]
		];
	}, ce = M(e);
	w(I, C, S(0, 1, 5), x, n, "paint", void 0, ce.skin), w(D, C, [0, .072], b, L, "trim"), w(D, C, [.925, 1], b, n, "paint");
	let B = S(.072, .925, 8);
	w(D, [
		-1,
		-.97,
		-.92
	], B, b, n, "paint"), w(D, [
		.92,
		.97,
		1
	], B, b, n, "paint"), w(D, C.slice(2, -2), B, b, oe, "glass"), w(k, C.slice(1, -1), [
		.04,
		.18,
		.27
	], b, R, "trim", void 0, j.add(1));
	let V = (e, t) => k(e * N(.48, .55, t), N(.4, .65, t)), H = S(-1, 1, 8);
	w(V, H, [
		0,
		.5,
		1
	], b, L, "trim", void 0, j.add(2)), w(V, H, [.3, .39], b, z, "alloy", void 0, j.add(3)), w(V, H, [.72, .78], b, z, "alloy", void 0, j.add(3)), w(k, [
		-.175,
		0,
		.175
	], [.105, .24], b, se, "plain", void 0, j.add(4)), t([
		-.125,
		.46,
		0
	], [
		4.77,
		.14,
		1.42
	], ie, "trim"), t([
		-1.11,
		.55,
		0
	], [
		2.76,
		.08,
		1.74
	], "#565c62", "trim"), t([
		-1.1,
		2.022,
		0
	], [
		2.78,
		.035,
		1.52
	], ie, "trim");
	let le = (e) => (t, n) => [
		e,
		n,
		(E(e, n) - .015) * t
	], ue = [
		.56,
		.78,
		1.02,
		u,
		1.54,
		1.78,
		2.015
	];
	w(le(.095), [-1, 1], ue, x, ie, "trim"), w(le(.165), [-1, 1], ue, b, ie, "trim"), t([
		1.37,
		1.12,
		0
	], [
		.39,
		.19,
		1.74
	], R, "trim"), t([
		1.15,
		1.27,
		-.46
	], [
		.07,
		.31,
		.31
	], L, "trim"), w((e, t) => [
		a - (.112 + .024 * Math.sin(Math.PI * t)) * (1 - .76 * e ** 4),
		N(.43 + .05 * e * e, .62, t),
		.893 * e
	], C, [
		0,
		.25,
		.63,
		1
	], x, R, "trim"), t([
		-2.6079999999999997,
		2.043,
		0
	], [
		.046,
		.044,
		.33
	], L, "trim"), t([
		-2.633,
		2.043,
		0
	], [
		.018,
		.027,
		.268
	], "#701824", "brakeLamp");
	let de = "#18558a", fe = "#f4ce42";
	if (r) {
		t([
			-.38,
			2.487,
			0
		], [
			.245,
			.081,
			1.18
		], L, "trim"), re(t, [
			-.38,
			2.538,
			0
		], [
			.228,
			.06,
			1.15
		], "#428bdd"), t([
			-2.03,
			2.493,
			0
		], [
			.173,
			.08,
			1.07
		], L, "trim"), re(t, [
			-2.03,
			2.541,
			0
		], [
			.155,
			.057,
			1.04
		], "#428bdd"), w(k, [
			-.42,
			-.34,
			-.26
		], [.54, .605], b, "#2a69be", "warningBlueA", void 0, j.add(6)), w(k, [
			.26,
			.34,
			.42
		], [.54, .605], b, "#2a69be", "warningBlueB", void 0, j.add(6)), O(A.add(), "AMBULANCE", {
			width: 1.5,
			height: .22,
			color: de,
			outward: y,
			point: (e, t) => ee(-e / .96, .81 - t / .8)
		}), O(ce.add(), "AMBULANCE", {
			width: 1.42,
			height: .18,
			color: de,
			outward: x,
			point: (e, t) => I(e / .77, .2 + t / .41)
		}), t([
			-1.26,
			.66,
			-.31
		], [
			1.5,
			.15,
			.4
		], z, "alloy");
		for (let e of [-1.88, -.67]) t([
			e,
			.79,
			-.31
		], [
			.07,
			.29,
			.42
		], z, "alloy");
		t([
			-1.26,
			.944,
			-.31
		], [
			1.96,
			.063,
			.57
		], z, "alloy"), t([
			-1.29,
			1.014,
			-.31
		], [
			1.84,
			.1,
			.51
		], "#397b87", "plain"), t([
			-.6,
			1.088,
			-.31
		], [
			.34,
			.058,
			.46
		], "#77a7ad", "plain"), t([
			-1.29,
			1.083,
			-.31
		], [
			.12,
			.026,
			.52
		], R, "trim"), t([
			-.94,
			1.14,
			.67
		], [
			1.39,
			.96,
			.34
		], "#cedad9", "plain");
		for (let e of [-1.37, -.72]) t([
			e,
			1.38,
			.492
		], [
			.22,
			.037,
			.031
		], R, "trim");
		t([
			-1.96,
			.9,
			.62
		], [
			.39,
			.13,
			.36
		], "#397b87", "plain"), t([
			-1.955,
			1.13,
			.78
		], [
			.38,
			.37,
			.1
		], "#397b87", "plain");
	}
	for (let s of [-1, 1]) {
		let v = s < 0 ? "doorFL" : "doorFR", y = s < 0 ? "trunk" : "doorRR", C = [
			0,
			0,
			s
		], T = (e, t, n = 0) => [
			e,
			t,
			s * (E(e, t) + n)
		], A = (e, t) => {
			if (e !== a) return S(e, t, Math.ceil((t - e) / .23));
			let n = -2.09;
			return [...S(a, n, 5), ...S(n, t, Math.ceil((t - n) / .23)).slice(1)];
		}, M = (e, t, r, i, a) => w(T, A(e, t), S(r, i, 5), C, n, "paint", a);
		M(a, .208, l, u), w(T, A(a, .208), S(u, d, 8), C, n, "paint"), e([
			[
				a,
				.58,
				s * .855
			],
			[
				.135,
				.58,
				s * .91
			],
			[
				.135,
				2.01,
				s * .78
			],
			[
				a,
				2.01,
				s * .77
			]
		], [
			0,
			0,
			-s
		], ie, "trim"), w((e, t) => [
			a,
			t,
			s * N(.765, E(a, t), e)
		], [
			0,
			.5,
			1
		], [
			.62,
			.9,
			u,
			1.56,
			1.82,
			d
		], x, n, "paint"), M(m, h, l, u, v), M(1.172, f, l, u);
		let ne = (e, t) => T(N(m, N(h, .718, t), e), N(u, d, t)), re = [
			0,
			.055,
			.27,
			.5,
			.73,
			.93,
			1
		], P = S(.065, .92, 7);
		w(ne, re, [0, .065], C, L, "trim", v), w(ne, re, [.92, 1], C, n, "paint", v), w(ne, [0, .055], P, C, L, "trim", v), w(ne, [.93, 1], P, C, L, "trim", v), w(ne, re.slice(1, -1), P, C, oe, "glass", v), w((e, t) => T(N(N(1.172, p, t), D(s, t)[0], e), N(u, d, t)), [
			0,
			.5,
			1
		], S(0, .999, 9), C, n, "paint");
		let I = a;
		for (let t of _) {
			M(I, t - g, c, l);
			let r = (e, n) => {
				let r = t + g * Math.cos(e), i = c + .36 * Math.sin(e);
				return T(r, N(i, l, n), .015 * Math.sin(Math.PI * n) * Math.sin(e));
			}, a = S(0, Math.PI, 18);
			w(r, a, [
				0,
				.13,
				.22
			], C, L, "trim"), w(r, a, [
				.22,
				.38,
				.6,
				.8,
				1
			], C, n, "paint"), i(e, {
				x: t,
				side: s,
				trackZ: .953,
				radius: .35,
				width: .215,
				segments: 22
			}, t > 0), I = t + g;
		}
		M(I, o, c, l), w((e, t) => {
			let n = ee(s, e), r = Math.abs(n[2]) - E(n[0], n[1]);
			return T(n[0], N(l, n[1], t), r * t);
		}, S(0, 1, 7), S(0, 1, 6), C, n, "paint"), w((e, t) => T(e, N(.51, .62, t), .017 + .008 * Math.sin(Math.PI * t)), S(-1.12, 1.17, 12), [
			0,
			.3,
			.68,
			1
		], C, R, "trim"), w((e, t) => T(e, N(1.13, 1.155, t), .008), S(-2.27, .04, 12), [0, 1], C, R, "trim"), t([
			-.09,
			1.18,
			s * .994
		], [
			.13,
			.035,
			.036
		], L, "trim"), t([
			.46,
			1.18,
			s * .994
		], [
			.14,
			.04,
			.039
		], L, "trim", v), t([
			1.03,
			1.33,
			s * 1.018
		], [
			.12,
			.05,
			.14
		], L, "trim", v);
		let z = (e, t) => [
			1.045 + .115 * Math.cos(e) * Math.cos(t),
			1.365 + .076 * Math.sin(t),
			s * (1.113 + .078 * Math.sin(e) * Math.cos(t))
		];
		w(z, S(0, Math.PI, 10), S(-1.55, 1.55, 8), C, L, "trim", v), w(z, S(Math.PI, 2 * Math.PI, 10), S(-1.55, 1.55, 8), [
			0,
			0,
			-s
		], L, "trim", v), t([
			1.08,
			.83,
			s * .48
		], [
			.4,
			.16,
			.45
		], ae, "trim"), t([
			.9,
			1.1,
			s * .48
		], [
			.11,
			.52,
			.42
		], ae, "trim");
		let se = (e) => (t, n) => {
			let r = N(.7, .75, t) + e, i = N(.84, .92, t) - e, a = s * N(.56 + e, .94 - e, t);
			return k(a, N(r, i, n));
		};
		w(se(0), S(0, 1, 5), [
			0,
			.5,
			1
		], b, L, "trim", void 0, j.add(4)), w(se(.03), S(0, 1, 5), [
			0,
			.5,
			1
		], b, "#f8f4e8", "headlamp", void 0, j.add(5));
		let ce = (e, t) => {
			let n = E(a, N(.88, 1.61, t));
			return [
				-2.565 - .018 * Math.sin(Math.PI * e),
				N(.88, 1.61, t),
				s * (n - N(.076, .014, e))
			];
		};
		w(ce, S(0, 1, 4), S(0, .45, 4), x, "#b81d2a", "rearPosition"), w(ce, S(0, 1, 4), S(.52, 1, 4), x, "#701824", "brakeLamp");
		let B = (e, t) => [
			-2.569 - .041 * Math.sin(Math.PI * e) * Math.sin(Math.PI * t),
			N(.62, 2.004, t),
			s * N(.007, Math.min(N(.853, .767, t ** 1.4), E(a, N(.62, 2.004, t)) - .086), e)
		];
		if (r) {
			let e = [
				0,
				.19,
				.265,
				.335,
				.34,
				.415,
				.485,
				.49,
				.565,
				.635,
				.64,
				.715,
				.785,
				1
			];
			for (let t = 1; t < e.length; t++) {
				let r = e[t - 1], i = e[t], a = (e) => .13 * Math.min(.9, Math.max(.1, e)), o = (e, t) => B(e, N(r === 0 ? 0 : r + a(e), i === 1 ? 1 : i + a(e), t)), s = t % 3 == 2 ? fe : t % 3 == 0 ? "#d94e39" : n, c = r === 0 || i === 1 ? [
					0,
					.5,
					1
				] : [0, 1];
				w(o, [0, .1], c, x, n, "paint", y), w(o, S(.1, .9, 8), c, x, s, s === n ? "paint" : "plain", y), w(o, [.9, 1], c, x, n, "paint", y);
			}
		} else w(B, S(0, 1, 10), S(0, 1, 12), x, n, "paint", y);
		let V = (e, t) => {
			let n = B(e, t);
			return n[0] = -2.5229999999999997, n;
		};
		w(V, S(0, 1, 5), S(0, 1, 7), b, n, "paint", y);
		for (let t of [0, 1]) e([
			B(t, 0),
			B(t, 1),
			V(t, 1),
			V(t, 0)
		], [
			0,
			0,
			t === 0 ? -s : s
		], n, "paint", void 0, y);
		for (let t of [0, 1]) e([
			B(0, t),
			B(1, t),
			V(1, t),
			V(0, t)
		], [
			0,
			t === 0 ? -1 : 1,
			0
		], n, "paint", void 0, y);
		if (t([
			-2.598,
			1.02,
			s * .145
		], [
			.033,
			.048,
			.137
		], L, "trim", y), r) {
			w((e, t) => [
				e,
				d + t * te(e),
				s * E(e, d)
			], F, [
				0,
				.4,
				1
			], C, n, "paint");
			for (let [e, t, n] of [[
				-2.46,
				.18,
				"body"
			], [
				.238,
				1.145,
				v
			]]) {
				let r = (e, t) => T(e, t, .009);
				w(r, S(e, t, 14), [1.01, 1.13], C, fe, "plain", n), w(r, S(e, t, 14), [1.13, 1.177], C, de, "plain", n);
			}
			let t = (e, t, n) => T(-1.94 + Math.cos(e) * t - Math.sin(e) * n, 1.555 + Math.sin(e) * t + Math.cos(e) * n, .011), r = S(0, 2 * Math.PI, 6).slice(0, -1), i = .046, a = i * Math.sqrt(3);
			e(r.map((e) => t(e, a, -.046)), C, de, "plain");
			for (let n of r) e([
				t(n, a, -.046),
				t(n, .215, -.046),
				t(n, .215, i),
				t(n, a, i)
			], C, de, "plain");
			O(e, "AMBULANCE", {
				width: 1.6,
				height: .23,
				color: de,
				outward: C,
				point: (e, t) => T(-.8 + s * e, 1.439 + t, .014)
			});
		}
	}
	j.draw(), A.draw(), ce.draw(), t([
		-2.589,
		.76,
		-.3
	], [
		.024,
		.09,
		.28
	], se, "plain", "trunk");
}
function de(e, t, n, r, i = v) {
	let a = ce(e, t);
	return l(a, B(e), (n, r) => {
		e === "bus" ? V(n, r, a, t, i) : e === "tractor" ? H(n, r, a, t, i) : e === "van" ? ue(n, r, a, !1, i) : le(n, r, a, t, i);
	}, n, r);
}
//#endregion
//#region src/vehicles/maritimeShape.ts
var fe = (e) => {
	let t = Math.hypot(...e) || 1;
	return [
		e[0] / t,
		e[1] / t,
		e[2] / t
	];
};
function pe(e, t) {
	let n = Math.imul(e | 0, 374761393) + Math.imul(t | 0, 668265263) | 0;
	return n = Math.imul(n ^ n >>> 13, 1274126177), ((n ^ n >>> 16) >>> 0) / 4294967296;
}
var me = [
	"#205d78",
	"#1e3d59",
	"#a33c34",
	"#2c6b58",
	"#d68c2d"
], he = [
	"#1e4f73",
	"#247f7e",
	"#9e3636",
	"#29425c",
	"#c9852e"
], ge = [
	"#243d54",
	"#2d4c3e",
	"#4a332d",
	"#2c343d",
	"#1e4b66"
], _e = [
	"#c24034",
	"#2b5e8f",
	"#d68d2e",
	"#2d7357",
	"#6b4c3b",
	"#455869",
	"#b8553b"
], U = "#edece4", ve = "#8f2c28", ye = "#9b744d", be = "#6c767d", xe = "#171c22", W = "#c8d0d4", Se = "#1d2c36", Ce = "#d9d4c7";
function we(e, t) {
	let n = e === "bayBoat" ? me : e === "touristShip" ? he : ge;
	return t === 1 ? n[0] : n[Math.floor(pe(t, e.charCodeAt(0) * 43) * n.length)];
}
function Te(e, t, n, r, i, a = "plain", o = "paint") {
	for (let s = 1; s < t.length; s++) {
		let c = t[s - 1], l = t[s];
		for (let t of [-1, 1]) e([
			[
				c[0],
				c[1],
				0
			],
			[
				l[0],
				l[1],
				0
			],
			[
				l[0],
				l[2],
				t * l[4]
			],
			[
				c[0],
				c[2],
				t * c[4]
			]
		], [
			0,
			-.65,
			t * .75
		], n, a), e([
			[
				c[0],
				c[2],
				t * c[4]
			],
			[
				l[0],
				l[2],
				t * l[4]
			],
			[
				l[0],
				l[3],
				t * l[5]
			],
			[
				c[0],
				c[3],
				t * c[5]
			]
		], [
			0,
			.15,
			t * .98
		], r, o), e([
			[
				c[0],
				c[3],
				0
			],
			[
				l[0],
				l[3],
				0
			],
			[
				l[0],
				l[3],
				t * l[5]
			],
			[
				c[0],
				c[3],
				t * c[5]
			]
		], [
			0,
			1,
			0
		], i, "plain");
	}
	let s = t[0];
	e([
		[
			s[0],
			s[1],
			0
		],
		[
			s[0],
			s[2],
			-s[4]
		],
		[
			s[0],
			s[3],
			-s[5]
		],
		[
			s[0],
			s[3],
			s[5]
		],
		[
			s[0],
			s[2],
			s[4]
		]
	], [
		-1,
		0,
		0
	], r, o);
}
function Ee(e, t, n) {
	Te(e, [
		[
			-4.6,
			.05,
			.45,
			1.15,
			1.25,
			1.42
		],
		[
			-2.5,
			0,
			.42,
			1.2,
			1.4,
			1.56
		],
		[
			.5,
			0,
			.44,
			1.26,
			1.42,
			1.58
		],
		[
			2.6,
			.08,
			.56,
			1.38,
			1.05,
			1.28
		],
		[
			4.1,
			.34,
			.82,
			1.54,
			.42,
			.62
		],
		[
			4.9,
			.85,
			1.18,
			1.66,
			.04,
			.06
		]
	], U, n, ye, "plain", "paint"), t([
		-4.85,
		.56,
		0
	], [
		.55,
		.14,
		2.35
	], U, "plain");
	for (let e of [-1, 1]) t([
		-5.1,
		.92,
		e * .48
	], [
		.52,
		.72,
		.34
	], xe, "trim"), t([
		-5.12,
		.38,
		e * .48
	], [
		.28,
		.58,
		.12
	], "#394048", "alloy"), t([
		2.8,
		1.62,
		e * .98
	], [
		2.4,
		.04,
		.04
	], W, "alloy"), t([
		1.7,
		1.46,
		e * 1.18
	], [
		.04,
		.34,
		.04
	], W, "alloy"), t([
		3.8,
		1.64,
		e * .62
	], [
		.04,
		.32,
		.04
	], W, "alloy"), t([
		-2.4,
		1.42,
		e * 1.04
	], [
		2.8,
		.36,
		.48
	], Ce, "plain"), t([
		-2.4,
		1.72,
		e * 1.24
	], [
		2.8,
		.28,
		.1
	], Ce, "plain");
	t([
		.9,
		1.65,
		0
	], [
		2.1,
		.68,
		1.9
	], U, "plain"), t([
		1.35,
		1.82,
		0
	], [
		.55,
		.48,
		1.45
	], "#343b42", "trim"), t([
		1.05,
		2.04,
		.36
	], [
		.06,
		.32,
		.32
	], W, "alloy"), t([
		.15,
		2.66,
		0
	], [
		3.1,
		.12,
		2.05
	], U, "plain");
	for (let n of [-1, 1]) t([
		-1.15,
		2.02,
		n * .94
	], [
		.09,
		1.24,
		.09
	], W, "alloy"), e([
		[
			-.1,
			1.98,
			n * .96
		],
		[
			1.75,
			1.98,
			n * .96
		],
		[
			1.35,
			2.6,
			n * .94
		],
		[
			-.1,
			2.6,
			n * .94
		]
	], [
		0,
		0,
		n
	], Se, "glass");
	e([
		[
			1.92,
			1.98,
			-.94
		],
		[
			1.92,
			1.98,
			.94
		],
		[
			1.42,
			2.6,
			.9
		],
		[
			1.42,
			2.6,
			-.9
		]
	], [
		1,
		.45,
		0
	], Se, "glass"), t([
		.85,
		2.98,
		0
	], [
		.1,
		.62,
		.1
	], W, "alloy"), t([
		.85,
		3.3,
		0
	], [
		.12,
		.12,
		.12
	], "#f8f4e8", "headlamp"), t([
		1.45,
		2.68,
		-.98
	], [
		.14,
		.08,
		.08
	], "#e02a36", "tailLamp"), t([
		1.45,
		2.68,
		.98
	], [
		.14,
		.08,
		.08
	], "#2ad66a", "headlamp");
}
function De(e, t, n) {
	Te(e, [
		[
			-12.6,
			0,
			.95,
			2.45,
			2.95,
			3.25
		],
		[
			-8.5,
			0,
			.95,
			2.45,
			3.35,
			3.55
		],
		[
			2.5,
			0,
			.95,
			2.5,
			3.35,
			3.55
		],
		[
			7.8,
			.15,
			1.15,
			2.68,
			2.45,
			2.85
		],
		[
			11.2,
			.55,
			1.55,
			2.95,
			1.05,
			1.45
		],
		[
			13.2,
			1.35,
			2.25,
			3.2,
			.1,
			.16
		]
	], ve, U, ye, "plain", "plain");
	for (let e of [-1, 1]) t([
		-1.8,
		1.95,
		e * 3.52
	], [
		18.5,
		.42,
		.08
	], n, "paint");
	t([
		-1.8,
		2.55,
		0
	], [
		17.8,
		.16,
		6.2
	], be, "plain"), t([
		-1.8,
		4.95,
		0
	], [
		18.2,
		.18,
		6.35
	], U, "plain");
	for (let e = 0; e < 7; e++) {
		let n = -8.5 + e * 2.1;
		for (let e of [-1, 1]) t([
			n,
			3.05,
			e * 1.75
		], [
			.75,
			.55,
			1.55
		], Ce, "plain");
	}
	for (let n of [-1, 1]) {
		e([
			[
				-10.4,
				3.15,
				n * 3.08
			],
			[
				6.8,
				3.15,
				n * 3.08
			],
			[
				6.8,
				4.82,
				n * 3.08
			],
			[
				-10.4,
				4.82,
				n * 3.08
			]
		], [
			0,
			0,
			n
		], Se, "glass"), t([
			-1.8,
			2.84,
			n * 3.06
		], [
			17.4,
			.62,
			.1
		], U, "plain");
		for (let e = 0; e < 8; e++) t([
			-10.2 + e * 2.4,
			4,
			n * 3.07
		], [
			.14,
			1.72,
			.08
		], xe, "trim");
		t([
			-3.6,
			5.58,
			n * 3.06
		], [
			13.5,
			.06,
			.06
		], W, "alloy"), t([
			-3.6,
			5.26,
			n * 3.06
		], [
			13.5,
			.04,
			.04
		], W, "alloy");
		for (let e = 0; e < 6; e++) t([
			-9.8 + e * 2.5,
			5.3,
			n * 3.06
		], [
			.06,
			.62,
			.06
		], W, "alloy");
		t([
			-7.5,
			5.42,
			n * 2.7
		], [
			2.4,
			.72,
			.85
		], "#d95b2b", "plain");
	}
	t([
		-4.2,
		6.85,
		0
	], [
		9.8,
		.12,
		4.8
	], U, "plain");
	for (let e of [-1, 1]) for (let n of [
		-8.6,
		-4.2,
		.2
	]) t([
		n,
		5.9,
		e * 2.2
	], [
		.12,
		1.85,
		.12
	], W, "alloy");
	t([
		4.2,
		5.85,
		0
	], [
		5.2,
		1.65,
		5.1
	], U, "plain"), t([
		4.1,
		6.76,
		0
	], [
		5.5,
		.18,
		5.35
	], U, "plain"), t([
		4.2,
		5.16,
		0
	], [
		5.3,
		.32,
		5.2
	], n, "paint"), e([
		[
			6.82,
			5.75,
			-2.42
		],
		[
			6.82,
			5.75,
			2.42
		],
		[
			6.45,
			6.62,
			2.32
		],
		[
			6.45,
			6.62,
			-2.32
		]
	], [
		1,
		.3,
		0
	], Se, "glass");
	for (let t of [-1, 1]) e([
		[
			2.2,
			5.75,
			t * 2.56
		],
		[
			6.72,
			5.75,
			t * 2.56
		],
		[
			6.42,
			6.62,
			t * 2.48
		],
		[
			2.2,
			6.62,
			t * 2.48
		]
	], [
		0,
		0,
		t
	], Se, "glass");
	t([
		1.8,
		7.65,
		0
	], [
		1.9,
		1.75,
		1.15
	], n, "paint"), t([
		1.8,
		8.58,
		0
	], [
		1.7,
		.25,
		1.05
	], xe, "trim"), t([
		4.8,
		7.9,
		0
	], [
		.18,
		2.2,
		.18
	], W, "alloy"), t([
		4.8,
		8.5,
		0
	], [
		.14,
		.1,
		1.8
	], W, "alloy"), t([
		4.8,
		9.05,
		0
	], [
		.18,
		.18,
		.18
	], "#f8f4e8", "headlamp");
}
function Oe(e, t, n, r) {
	Te(e, [
		[
			-18.8,
			0,
			1.35,
			3.45,
			4.1,
			4.65
		],
		[
			-14,
			0,
			1.35,
			3.45,
			4.65,
			4.95
		],
		[
			7.5,
			0,
			1.35,
			3.45,
			4.65,
			4.95
		],
		[
			13.5,
			.2,
			1.6,
			3.75,
			3.2,
			3.85
		],
		[
			17.2,
			.6,
			2,
			4.15,
			1.35,
			2.05
		],
		[
			19.2,
			1.4,
			2.7,
			4.45,
			.14,
			.24
		]
	], ve, n, be, "plain", "paint");
	for (let e of [-1, 1]) t([
		-1.8,
		3.72,
		e * 4.75
	], [
		22,
		.55,
		.28
	], U, "plain");
	t([
		15.2,
		4.15,
		0
	], [
		4.2,
		.55,
		4.6
	], be, "plain"), t([
		16.8,
		4.55,
		0
	], [
		1.1,
		.45,
		1.8
	], xe, "trim");
	let i = 7;
	for (let e = 0; e < 3; e++) {
		let n = -6.8 + e * 6.4;
		for (let e = -1; e <= 1; e++) {
			let a = e * 2.56, o = pe(r, i++) > .35 ? 3 : 2;
			for (let e = 0; e < o; e++) {
				let o = 4.62 + e * 2.48, s = _e[Math.floor(pe(r, i++) * _e.length)];
				t([
					n,
					o,
					a
				], [
					5.85,
					2.38,
					2.36
				], s, "plain");
				for (let e = -2; e <= 2; e++) t([
					n + e * 1.15,
					o,
					a
				], [
					.06,
					2.36,
					2.4
				], "#2a2e33", "trim");
			}
		}
	}
	t([
		9.8,
		6.2,
		-3.5
	], [
		1.05,
		5.4,
		1.05
	], "#d99b2b", "plain"), t([
		7.2,
		8.9,
		-3.5
	], [
		6.4,
		.52,
		.52
	], "#d99b2b", "plain"), t([
		-14.8,
		6.1,
		0
	], [
		5.4,
		5.2,
		8.4
	], U, "plain"), t([
		-14.6,
		9.5,
		0
	], [
		4.2,
		1.75,
		9.6
	], U, "plain"), t([
		-14.6,
		10.45,
		0
	], [
		4.4,
		.22,
		9.8
	], U, "plain"), e([
		[
			-12.48,
			9.2,
			-4.6
		],
		[
			-12.48,
			9.2,
			4.6
		],
		[
			-12.48,
			10.15,
			4.6
		],
		[
			-12.48,
			10.15,
			-4.6
		]
	], [
		1,
		0,
		0
	], Se, "glass");
	for (let n of [-1, 1]) e([
		[
			-16.4,
			9.2,
			n * 4.82
		],
		[
			-12.55,
			9.2,
			n * 4.82
		],
		[
			-12.55,
			10.15,
			n * 4.82
		],
		[
			-16.4,
			10.15,
			n * 4.82
		]
	], [
		0,
		0,
		n
	], Se, "glass"), t([
		-14.8,
		5.4,
		n * 4.55
	], [
		3.2,
		1.1,
		1.1
	], "#d95b2b", "plain");
	t([
		-16.8,
		11.4,
		0
	], [
		2.2,
		2.6,
		1.65
	], n, "paint"), t([
		-16.8,
		12.8,
		0
	], [
		2,
		.45,
		1.5
	], xe, "trim"), t([
		-13.8,
		12.2,
		0
	], [
		.22,
		3.4,
		.22
	], W, "alloy"), t([
		-13.8,
		13.1,
		0
	], [
		.16,
		.14,
		2.6
	], W, "alloy"), t([
		-13.8,
		13.95,
		0
	], [
		.22,
		.22,
		.22
	], "#f8f4e8", "headlamp");
}
function ke(e, t, n, r) {
	let i = we(e, t), o = () => ({
		positions: [],
		normals: [],
		uvs: [],
		colors: [],
		indices: [],
		skipTangentGeneration: !0
	}), s = o(), c = o(), l = o();
	function u(e, t, n, r, i) {
		e.positions.push(t[0], t[1], t[2]), e.normals.push(n[0], n[1], n[2]), e.uvs.push(i, .5), e.colors.push(r[0], r[1], r[2], 1);
	}
	function d(e, t) {
		return t === "glass" ? {
			mesh: l,
			layer: "details"
		} : e === i && t === "paint" ? {
			mesh: c,
			layer: "paint"
		} : {
			mesh: s,
			layer: "details"
		};
	}
	let f = (e, t, r, i = "plain", o) => {
		let [s, c, l] = e, f = c.map((e, t) => e - s[t]), p = l.map((e, t) => e - s[t]), m = [
			f[1] * p[2] - f[2] * p[1],
			f[2] * p[0] - f[0] * p[2],
			f[0] * p[1] - f[1] * p[0]
		], h = Math.hypot(...m);
		if (h < 1e-7) return;
		let g = m.reduce((e, n, r) => e + n * t[r], 0) < 0, { mesh: _, layer: v } = d(r, i), y = _.positions.length / 3, b = v === "paint" ? [
			1,
			1,
			1
		] : n(r), x = a(i), S = fe(m.map((e) => e / h * (g ? -1 : 1)));
		e.forEach((e, t) => u(_, e, o?.[t] ?? S, b, x));
		for (let t = 1; t < e.length - 1; t++) _.indices.push(y, y + t + +!!g, y + t + +!g);
	}, p = (e, t, i, o = "plain") => {
		let { mesh: s, layer: c } = d(i, o), l = s.positions.length / 3, f = c === "paint" ? [
			1,
			1,
			1
		] : n(i), p = a(o);
		for (let n = 0; n < r.positions.length; n += 3) u(s, [
			e[0] + r.positions[n] * t[0],
			e[1] + r.positions[n + 1] * t[1],
			e[2] + r.positions[n + 2] * t[2]
		], r.normals.slice(n, n + 3), f, p);
		for (let e of r.indices) s.indices.push(l + e);
	};
	return e === "bayBoat" ? Ee(f, p, i) : e === "touristShip" ? De(f, p, i) : Oe(f, p, i, t), {
		model: {
			body: {
				details: s,
				paint: c,
				glass: l
			},
			parts: []
		},
		defaultPaint: i
	};
}
//#endregion
//#region src/vehicles/coastalVehicleShape.ts
var G = "#e9eeeb", Ae = "#213743", K = "#abb7ba", je = "#666f74", Me = "#262d34", Ne = "#282e34", Pe = "#e9ba43", Fe = "#d92e3b", Ie = [
	0,
	1,
	0
], Le = [
	1,
	0,
	0
], Re = -11.68, q = 1.16, ze = [{
	id: "trunk",
	label: "Stern Vehicle Ramp",
	group: "trunk",
	pivot: [
		Re,
		q,
		0
	],
	axis: [
		0,
		0,
		1
	],
	maxAngle: 1.66
}];
function Be(e, t, n) {
	Te(e, [
		[
			-11.66,
			-.46,
			.24,
			q,
			3.13,
			3.92
		],
		[
			-10.8,
			-.64,
			.22,
			q,
			3.64,
			4.12
		],
		[
			-8.8,
			-.7,
			.23,
			q,
			3.75,
			4.25
		],
		[
			-4.5,
			-.73,
			.23,
			q,
			3.78,
			4.26
		],
		[
			0,
			-.73,
			.24,
			q,
			3.75,
			4.24
		],
		[
			5.8,
			-.68,
			.24,
			q,
			3.65,
			4.17
		],
		[
			8.68,
			-.53,
			.29,
			q,
			3.25,
			3.82
		],
		[
			10.33,
			-.22,
			.34,
			q,
			2.45,
			3.12
		],
		[
			11.45,
			-.02,
			.45,
			q,
			1.26,
			2.04
		],
		[
			11.96,
			.13,
			.65,
			q,
			.27,
			.67
		],
		[
			12.11,
			.29,
			.77,
			q,
			.035,
			.17
		]
	], "#7b3537", n, je, "plain", "paint"), e([
		[
			12.11,
			.29,
			0
		],
		[
			12.11,
			.77,
			-.035
		],
		[
			12.11,
			q,
			-.17
		],
		[
			12.11,
			q,
			.17
		],
		[
			12.11,
			.77,
			.035
		]
	], Le, n, "paint"), t([
		-.95,
		1.1789999999999998,
		0
	], [
		20.7,
		.038,
		4.9
	], "#555f64", "plain");
	for (let e of [
		-10.1,
		-8.1,
		-6.1,
		-4.1,
		-2.1,
		-.1,
		1.9,
		3.9,
		5.9,
		7.9
	]) t([
		e,
		1.2029999999999998,
		0
	], [
		1.05,
		.008,
		.07
	], G, "plain");
	t([
		-11.67,
		2.58,
		0
	], [
		.12,
		2.84,
		5.23
	], "#647278", "plain", "trunk");
	for (let e of [-2.5, 2.5]) t([
		-11.742,
		2.58,
		e
	], [
		.05,
		2.84,
		.11
	], Pe, "plain", "trunk");
	for (let e of [
		.08,
		.43,
		.78,
		1.13,
		1.48,
		1.83,
		2.18,
		2.53,
		2.78
	]) t([
		-11.596,
		q + e,
		0
	], [
		.043,
		.045,
		4.9
	], "#39454b", "alloy", "trunk");
	t([
		-11.51,
		1.085,
		0
	], [
		.41,
		.16,
		5.36
	], "#515b60", "trim");
	let r = (e, t) => [
		u(6.75, 6.42, t) + .21 * (1 - e * e),
		u(4.5, 5.54, t),
		u(2.46, 2.33, t) * e
	], i = [
		-1,
		-.95,
		-.66,
		-.632,
		-.32,
		-.292,
		-.014,
		.014,
		.292,
		.32,
		.632,
		.66,
		.95,
		1
	];
	h(e, r, i, [0, .1], Le, G, "plain"), h(e, r, i, [.94, 1], Le, G, "plain");
	for (let t = 1; t < i.length; t++) {
		let n = t % 2 == 1;
		h(e, r, i.slice(t - 1, t + 1), [
			.1,
			.54,
			.94
		], Le, n ? Me : Ae, n ? "trim" : "glass");
	}
	t([
		4.75,
		4.32,
		0
	], [
		4.3,
		.42,
		4.82
	], G, "plain"), t([
		3.06,
		4.97,
		0
	], [
		.155,
		1.12,
		4.57
	], G, "plain"), t([
		4.54,
		5.61,
		0
	], [
		4.25,
		.18,
		4.84
	], G, "plain"), t([
		5.96,
		5.82,
		0
	], [
		.26,
		.22,
		.38
	], Me, "trim"), _(e, [
		4.15,
		5.65,
		0
	], [
		4.15,
		6.75,
		0
	], .055, K, "alloy"), _(e, [
		4.15,
		6.48,
		-.58
	], [
		4.15,
		6.48,
		.58
	], .035, K, "alloy"), t([
		4.15,
		6.74,
		0
	], [
		.11,
		.12,
		.11
	], G, "headlamp"), t([
		6.46,
		4.12,
		0
	], [
		1.48,
		.17,
		7.72
	], G, "plain");
	for (let i of [-1, 1]) {
		let a = [
			0,
			0,
			i
		];
		t([
			-2.36,
			1.285,
			i * 3.37
		], [
			17.36,
			.18,
			.88
		], "#aab5b5", "plain"), t([
			-1.12,
			1.235,
			i * 2.56
		], [
			20.1,
			.026,
			.085
		], Pe, "plain"), t([
			4.12,
			2.61,
			i * 3.48
		], [
			2.78,
			2.92,
			.82
		], G, "plain"), t([
			4.12,
			1.54,
			i * 3.043
		], [
			.71,
			.65,
			.075
		], n, "paint"), t([
			4.4,
			4.26,
			i * 3.42
		], [
			5.03,
			.17,
			1.01
		], G, "plain");
		let o = (e, t) => [
			u(3.13, r(i, t)[0], e),
			u(4.5, 5.54, t),
			i * u(2.46, 2.33, t)
		];
		h(e, o, [
			0,
			.26,
			.5,
			.72,
			1
		], [0, .1], a, G, "plain"), h(e, o, [
			0,
			.26,
			.5,
			.72,
			1
		], [.94, 1], a, G, "plain");
		for (let [t, n] of [
			[0, .03],
			[.28, .307],
			[.54, .566],
			[.79, .816],
			[.97, 1]
		]) h(e, o, [t, n], [.1, .94], a, Me, "trim");
		for (let [t, n] of [
			[.03, .28],
			[.307, .54],
			[.566, .79],
			[.816, .97]
		]) h(e, o, [t, n], [
			.1,
			.54,
			.94
		], a, Ae, "glass");
		t([
			3.3,
			5.52,
			i * 2.38
		], [
			.24,
			.11,
			.13
		], i < 0 ? Fe : "#36c071", i < 0 ? "tailLamp" : "headlamp"), t([
			4.87,
			5.92,
			i * 1.6
		], [
			.86,
			.55,
			.48
		], n, "paint"), t([
			4.89,
			6.22,
			i * 1.6
		], [
			.74,
			.14,
			.44
		], Me, "trim");
		for (let t of [
			-10.6,
			-8.4,
			-6.2,
			-4,
			-1.8,
			.4,
			2.6,
			4.8,
			7
		]) _(e, [
			t,
			1.3,
			i * 3.79
		], [
			t,
			2.06,
			i * 3.79
		], .04, K, "alloy", 8);
		for (let [t, n] of [
			[9.25, 3.2],
			[10.95, 2.18],
			[11.86, .53]
		]) _(e, [
			t,
			q,
			i * n
		], [
			t,
			2.06,
			i * n
		], .038, K, "alloy", 8);
		for (let t of [1.68, 2.06]) _(e, [
			-10.65,
			t,
			i * 3.79
		], [
			7,
			t,
			i * 3.79
		], .034, K, "alloy", 8), _(e, [
			7,
			t,
			i * 3.79
		], [
			9.25,
			t,
			i * 3.2
		], .034, K, "alloy", 8), _(e, [
			9.25,
			t,
			i * 3.2
		], [
			10.95,
			t,
			i * 2.18
		], .034, K, "alloy", 8), _(e, [
			10.95,
			t,
			i * 2.18
		], [
			11.86,
			t,
			i * .53
		], .034, K, "alloy", 8);
		for (let t of [
			-9.9,
			-6.5,
			-3.1,
			.3,
			3.7,
			7.1
		]) {
			let n = i * (t < -9.5 ? 4.04 : t > 6.5 ? 3.93 : 4.2);
			_(e, [
				t,
				.54,
				n
			], [
				t,
				1.15,
				n
			], .166, Ne, "rubber", 12);
		}
		t([
			-11.64,
			1.68,
			i * 2.73
		], [
			.18,
			1.07,
			.25
		], G, "plain"), t([
			-11.738999999999999,
			2.01,
			i * 2.73
		], [
			.04,
			.13,
			.17
		], Fe, "tailLamp");
	}
}
function Ve(e, t, n, r, i, a, o) {
	let s = (e, i, a) => [
		t[0] + n[0] * e + r[0] * i + o[0] * a,
		t[1] + n[1] * e + r[1] * i + o[1] * a,
		t[2] + n[2] * e + r[2] * i + o[2] * a
	];
	for (let [t, n, r] of [[
		0,
		.91,
		Me
	], [
		.91,
		1,
		Pe
	]]) {
		let c = a * u(.52, 1, Math.min(1, t * 8)), l = a * u(1, .78, n ** 4);
		for (let a of [-1, 1]) {
			let u = a * .011;
			e([
				s(t * i, -c * .4, u),
				s(t * i, c * .6, u),
				s(n * i, l * .34, u),
				s(n * i, -l * .66, u)
			], [
				o[0] * a,
				o[1] * a,
				o[2] * a
			], r, "plain");
		}
	}
}
function He(e, t, n) {
	g(e, [
		[
			-2.12,
			1.79,
			.25,
			.33
		],
		[
			-1.77,
			1.72,
			.55,
			.62
		],
		[
			-1.28,
			1.67,
			.74,
			.8
		],
		[
			-.74,
			1.68,
			.83,
			.87
		],
		[
			-.14,
			1.68,
			.84,
			.88
		],
		[
			.48,
			1.65,
			.8,
			.88
		],
		[
			1.12,
			1.59,
			.72,
			.84
		],
		[
			1.64,
			1.5,
			.58,
			.74
		],
		[
			2.02,
			1.405,
			.43,
			.59
		],
		[
			2.29,
			1.35,
			.3,
			.39
		],
		[
			2.43,
			1.34,
			.12,
			.16
		],
		[
			2.465,
			1.34,
			.041,
			.065
		]
	], (e, t) => {
		let r = Math.sin(t);
		return (e >= -1 && e < -.31 || e > .15 && e < 2.25) && r > .06 && r < .94 ? [Ae, "glass"] : r < -.74 ? [Me, "trim"] : r < -.3 ? [G, "plain"] : [n, "paint"];
	}, 28), t([
		.16,
		1.14,
		0
	], [
		2.65,
		.15,
		1.18
	], Me, "trim"), t([
		1.13,
		1.54,
		0
	], [
		.24,
		.2,
		1.09
	], Me, "trim"), g(e, [
		[
			-1.79,
			2.29,
			.13,
			.25
		],
		[
			-1.3,
			2.48,
			.23,
			.51
		],
		[
			-.7,
			2.55,
			.29,
			.53
		],
		[
			-.13,
			2.53,
			.27,
			.45
		],
		[
			.45,
			2.44,
			.16,
			.3
		],
		[
			.82,
			2.38,
			.051,
			.12
		]
	], () => [G, "plain"], 24), g(e, [
		[
			-5.87,
			2.24,
			.081,
			.089
		],
		[
			-5.52,
			2.2,
			.12,
			.13
		],
		[
			-4.59,
			2.13,
			.163,
			.173
		],
		[
			-3.61,
			2.02,
			.208,
			.21
		],
		[
			-2.75,
			1.91,
			.281,
			.27
		],
		[
			-1.78,
			1.88,
			.38,
			.42
		]
	], (e) => e < -5.33 ? [G, "plain"] : [n, "paint"]);
	let r = [
		[
			-5.67,
			2.17,
			0
		],
		[
			-4.9,
			2.18,
			0
		],
		[
			-5.39,
			3.06,
			0
		],
		[
			-5.92,
			3.13,
			0
		]
	];
	for (let i of [-1, 1]) {
		e(r.map(([e, t]) => [
			e,
			t,
			i * .045
		]), [
			0,
			0,
			i
		], n, "paint");
		let a = [
			[
				-4.9,
				2.25,
				0
			],
			[
				-3.94,
				2.26,
				0
			],
			[
				-4.33,
				2.25,
				i * .91
			],
			[
				-4.69,
				2.25,
				i * 1.03
			]
		];
		e(a, Ie, G, "plain"), e(a.map(([e, t, n]) => [
			e,
			t - .04,
			n
		]), [
			0,
			-1,
			0
		], G, "plain");
		let o = i * .93;
		_(e, [
			-1.91,
			.058,
			o
		], [
			1.7,
			.058,
			o
		], .058, K, "alloy", 16), _(e, [
			1.7,
			.058,
			o
		], [
			1.96,
			.115,
			o
		], .056, K, "alloy", 14), _(e, [
			1.96,
			.115,
			o
		], [
			2.12,
			.255,
			o
		], .054, K, "alloy", 14);
		for (let t of [-1.2, 1.01]) _(e, [
			t,
			1.04,
			i * .49
		], [
			t,
			.49,
			i * .68
		], .062, K, "alloy"), _(e, [
			t,
			.49,
			i * .68
		], [
			t + .13,
			.092,
			o
		], .061, K, "alloy");
		t([
			-.95,
			2.55,
			i * .476
		], [
			.33,
			.153,
			.102
		], Me, "trim"), t([
			.45,
			1.34,
			i * .829
		], [
			.13,
			.05,
			.052
		], K, "alloy"), t([
			.42,
			1.135,
			i * .51
		], [
			.46,
			.23,
			.45
		], "#58616a", "trim"), t([
			.22,
			1.38,
			i * .51
		], [
			.13,
			.5,
			.43
		], "#58616a", "trim"), t([
			-4.56,
			2.275,
			i * .995
		], [
			.126,
			.065,
			.069
		], i < 0 ? Fe : "#32c86a", i < 0 ? "tailLamp" : "headlamp");
	}
	for (let t = 0; t < r.length; t++) {
		let i = r[t], a = r[(t + 1) % r.length], o = [
			a[1] - i[1],
			i[0] - a[0],
			0
		];
		e([
			[
				i[0],
				i[1],
				-.045
			],
			[
				a[0],
				a[1],
				-.045
			],
			[
				a[0],
				a[1],
				.045
			],
			[
				i[0],
				i[1],
				.045
			]
		], o, n, "paint");
	}
	_(e, [
		-.42,
		2.76,
		0
	], [
		-.42,
		3.25,
		0
	], .075, K, "alloy", 16), _(e, [
		-.42,
		3.06,
		0
	], [
		-.42,
		3.23,
		0
	], .2, Me, "trim", 16);
	for (let t of m(Math.PI / 5, Math.PI / 5 + 2 * Math.PI, 4).slice(0, -1)) {
		let n = [
			Math.cos(t),
			0,
			Math.sin(t)
		], r = [
			-n[2],
			0,
			n[0]
		];
		Ve(e, [
			-.42 + n[0] * .15,
			3.17,
			n[2] * .15
		], n, r, 4.67, .37, Ie);
	}
	_(e, [
		-5.44,
		2.35,
		.01
	], [
		-5.44,
		2.35,
		.27
	], .081, K, "alloy");
	for (let t of m(0, 2 * Math.PI, 3).slice(0, -1)) Ve(e, [
		-5.44,
		2.35,
		.25
	], [
		Math.cos(t),
		Math.sin(t),
		0
	], [
		-Math.sin(t),
		Math.cos(t),
		0
	], .6, .145, [
		0,
		0,
		1
	]);
	t([
		1.82,
		.97,
		0
	], [
		.19,
		.18,
		.23
	], Me, "trim"), t([
		1.917,
		.962,
		0
	], [
		.036,
		.128,
		.16
	], G, "headlamp"), t([
		-5.83,
		3.11,
		0
	], [
		.13,
		.07,
		.128
	], G, "headlamp");
}
//#endregion
//#region src/vehicles/roadServiceShape.ts
var J = "#23272d", Y = "#aab7bf", Ue = "#1f303c", We = "#faf4e5", Ge = "#d32d39", Ke = "#d99732", X = [
	1,
	0,
	0
], qe = [
	-1,
	0,
	0
], Je = [
	0,
	1,
	0
];
function Ye(e, t, n, r = v) {
	for (let t of [-.67, .66]) for (let n of [-1, 1]) r(e, {
		x: t,
		side: n,
		trackZ: .078,
		radius: .249,
		width: .079,
		segments: 22,
		spokes: 5,
		pivotZ: 0
	}, t > 0);
	g(e, [
		[
			-.995,
			.64,
			.064,
			.095
		],
		[
			-.9,
			.63,
			.154,
			.198
		],
		[
			-.77,
			.599,
			.202,
			.245
		],
		[
			-.52,
			.59,
			.219,
			.243
		],
		[
			-.27,
			.53,
			.184,
			.198
		],
		[
			-.14,
			.415,
			.098,
			.137
		]
	], (e, t) => Math.sin(t) < -.67 ? [J, "trim"] : [n, "paint"]), g(e, [
		[
			-.92,
			.785,
			.025,
			.082
		],
		[
			-.81,
			.807,
			.042,
			.171
		],
		[
			-.57,
			.81,
			.052,
			.185
		],
		[
			-.31,
			.783,
			.052,
			.159
		],
		[
			-.17,
			.738,
			.028,
			.076
		]
	], () => [J, "trim"]), h(e, (e, t) => {
		let n = .185 - .045 * ((e - .08) / .37) ** 2;
		return [
			e,
			.333 + .012 * Math.cos(t * Math.PI / 2),
			n * t
		];
	}, m(-.26, .42, 8), m(-1, 1, 8), Je, J, "trim"), g(e, [
		[
			-.37,
			.295,
			.036,
			.117
		],
		[
			-.21,
			.284,
			.051,
			.18
		],
		[
			.2,
			.286,
			.051,
			.17
		],
		[
			.42,
			.36,
			.108,
			.134
		]
	], () => [n, "paint"]);
	let i = (e, t) => [
		u(.39, .55, t) + .145 * (1 - e * e) * Math.sin(Math.PI * (.25 + .73 * t)),
		u(.37, .99, t) + .035 * (1 - e * e),
		(.12 + .1 * Math.sin(Math.PI * t * .81)) * e
	], a = M(e);
	h(a.skin, i, m(-1, 1, 14), m(0, 1, 11), X, n, "paint"), h(e, (e, t) => {
		let n = i(e, t);
		return n[0] -= .045 * (1 - e ** 4), n;
	}, m(-1, 1, 14), m(0, 1, 11), qe, J, "trim"), h(e, (e, t) => {
		let n = u(.32, 2.67, e), r = .267 + .023 * (1 - t * t);
		return [
			.66 + r * Math.cos(n),
			.249 + r * Math.sin(n),
			.092 * t
		];
	}, m(0, 1, 13), m(-1, 1, 8), Je, n, "paint"), g(e, [
		[
			.4,
			1.005,
			.051,
			.12
		],
		[
			.48,
			1.015,
			.077,
			.205
		],
		[
			.6,
			1.014,
			.062,
			.163
		],
		[
			.646,
			1.01,
			.031,
			.102
		]
	], () => [n, "paint"]), g(e, [
		[
			.629,
			1.01,
			.049,
			.117
		],
		[
			.658,
			1.01,
			.04,
			.102
		],
		[
			.669,
			1.012,
			.031,
			.071
		]
	], () => [We, "headlamp"]), g(e, [
		[
			-1.019,
			.672,
			.023,
			.086
		],
		[
			-1.005,
			.672,
			.037,
			.118
		],
		[
			-.978,
			.672,
			.042,
			.129
		]
	], () => [Ge, "rearPosition"]), g(e, [
		[
			-1.025,
			.706,
			.014,
			.067
		],
		[
			-1.012,
			.708,
			.021,
			.099
		],
		[
			-.992,
			.709,
			.025,
			.109
		]
	], () => ["#701824", "brakeLamp"]), t([
		-.975,
		.51,
		0
	], [
		.037,
		.085,
		.143
	], We, "plain");
	for (let n of [-1, 1]) {
		let r = [
			.365,
			1.047,
			n * .3
		];
		_(e, [
			.51,
			1.025,
			n * .09
		], r, .015, Y, "alloy"), _(e, r, [
			.365,
			1.047,
			n * .41
		], .022, J, "rubber"), _(e, [
			.4,
			1.045,
			n * .24
		], [
			.41,
			1.2,
			n * .33
		], .009, Y, "alloy"), t([
			.405,
			1.209,
			n * .351
		], [
			.051,
			.07,
			.098
		], J, "trim"), _(e, [
			.665,
			.253,
			n * .089
		], [
			.49,
			.74,
			n * .091
		], .024, Y, "alloy"), _(e, [
			-.69,
			.253,
			n * .09
		], [
			-.37,
			.46,
			n * .113
		], .025, J, "trim"), h(a.add(), (e, t) => i(n * e, t), m(.61, .91, 6), [
			.56,
			.6,
			.643
		], X, Ke, "headlamp");
	}
	a.draw(), _(e, [
		-.925,
		.324,
		.158
	], [
		-.48,
		.313,
		.145
	], .045, J, "trim"), _(e, [
		-.95,
		.327,
		.159
	], [
		-.91,
		.325,
		.158
	], .036, Y, "alloy");
}
var Xe = [
	{
		id: "doorFL",
		label: "Driver Cab Door",
		group: "doors",
		pivot: [
			3.05,
			1.96,
			-1.05
		],
		axis: [
			0,
			1,
			0
		],
		maxAngle: -1.08
	},
	{
		id: "doorFR",
		label: "Passenger Cab Door",
		group: "doors",
		pivot: [
			3.05,
			1.96,
			1.05
		],
		axis: [
			0,
			1,
			0
		],
		maxAngle: 1.08
	},
	{
		id: "trunk",
		label: "Left Box Door",
		group: "trunk",
		pivot: [
			-3.34,
			2.1,
			-1.07
		],
		axis: [
			0,
			1,
			0
		],
		maxAngle: -1.95
	},
	{
		id: "doorRR",
		label: "Right Box Door",
		group: "trunk",
		pivot: [
			-3.34,
			2.1,
			1.07
		],
		axis: [
			0,
			1,
			0
		],
		maxAngle: 1.95
	}
];
function Ze(e, t, n, r = !1, i = v) {
	let a = r ? n : "#dbe0de", o = r ? "paint" : "plain", s = "#fffdf3", c = 1.04, l = r ? 3.19 : 3.36, d = r ? 2.981 : 3.307;
	t([
		-3.405,
		d,
		0
	], [
		.035,
		.036,
		.34
	], J, "trim"), t([
		-3.426,
		d,
		0
	], [
		.018,
		.021,
		.29
	], "#701824", "brakeLamp");
	let f = 1.15, p = .09, g = (e) => [
		[
			e,
			c,
			-1.0599999999999998
		],
		[
			e,
			1.1300000000000001,
			-1.15
		],
		[
			e,
			l - p,
			-1.15
		],
		[
			e,
			l,
			-1.0599999999999998
		],
		[
			e,
			l,
			1.0599999999999998
		],
		[
			e,
			l - p,
			f
		],
		[
			e,
			1.1300000000000001,
			f
		],
		[
			e,
			c,
			1.0599999999999998
		]
	], y = g(-3.32), b = g(1.18);
	for (let t = 0; t < y.length; t++) {
		let n = (t + 1) % y.length, r = [
			0,
			(y[t][1] + y[n][1]) / 2 - (l + c) / 2,
			(y[t][2] + y[n][2]) / 2
		];
		e([
			y[t],
			b[t],
			b[n],
			y[n]
		], r, a, o);
	}
	e(b, X, a, o), t([
		-1.07,
		1.08,
		0
	], [
		4.42,
		.1,
		2.08
	], "#777c7d", "trim"), t([
		-1.08,
		l - .12,
		0
	], [
		4.37,
		.055,
		2.06
	], "#929a9c", "plain"), t([
		0,
		.67,
		0
	], [
		6.61,
		.26,
		1.49
	], J, "trim"), t([
		-3.3,
		.51,
		0
	], [
		.25,
		.17,
		2.2
	], Y, "alloy"), t([
		-3.314,
		1.09,
		0
	], [
		.08,
		.1,
		2.19
	], Y, "alloy"), t([
		-3.435,
		.77,
		0
	], [
		.035,
		.09,
		.34
	], We, "plain"), t([
		2.18,
		1.12,
		0
	], [
		2.05,
		.15,
		1.83
	], J, "trim"), t([
		2.87,
		1.76,
		0
	], [
		.42,
		.32,
		1.84
	], J, "trim"), t([
		2.59,
		1.99,
		-.49
	], [
		.055,
		.29,
		.29
	], "#353b43", "trim");
	let x = (e, t) => [
		u(3.21, 2.86, t) + .088 * (1 - e ** 2),
		u(1.97, 2.81, t),
		u(1.05, .95, t) * e
	], S = m(-1, 1, 16);
	h(e, x, S, [0, .075], X, J, "trim"), h(e, x, S, [.93, 1], X, n, "paint"), h(e, x, S, [
		.075,
		.33,
		.64,
		.93
	], X, Ue, "glass"), h(e, (e, t) => {
		let n = x(e, 1);
		return [
			u(1.3, n[0], t),
			n[1] + (1 - e * e) * (.116 * Math.sin(Math.PI * t) + .04 * (1 - t)),
			n[2]
		];
	}, S, m(0, 1, 10), Je, n, "paint"), e([
		[
			1.3,
			1.125,
			-1.03
		],
		[
			1.3,
			1.125,
			1.03
		],
		[
			1.3,
			2.81,
			.95
		],
		[
			1.3,
			2.81,
			-.95
		]
	], qe, n, "paint");
	let C = (e, t) => {
		let n = x(e, 0);
		return [
			n[0] + .125 * (1 - t) * (1 - e ** 4),
			u(.68, n[1], t),
			n[2] * u(.94, 1, t)
		];
	}, w = M(e);
	h(w.skin, C, S, m(0, 1, 10), X, n, "paint"), h(w.add(1), C, m(-.73, .73, 8), [
		.3,
		.38,
		.6,
		.68
	], X, J, "trim"), h(w.add(1), C, m(-.95, .95, 10), [
		.05,
		.13,
		.22
	], X, J, "trim");
	for (let e of [
		.37,
		.47,
		.57,
		.64
	]) h(w.add(2), C, m(-.69, .69, 8), [e, e + .019], X, Y, "alloy");
	if (r) {
		t([
			2.02,
			2.933,
			0
		], [
			.26,
			.14,
			1.49
		], J, "trim"), re(t, [
			2.03,
			3.026,
			0
		], [
			.23,
			.09,
			1.45
		], "#307fda"), t([
			-2.81,
			l + .082,
			0
		], [
			.265,
			.135,
			1.27
		], J, "trim"), re(t, [
			-2.82,
			l + .165,
			0
		], [
			.225,
			.062,
			1.23
		], "#307fda"), h(w.add(4), C, [
			-.5,
			-.43,
			-.36
		], [.5, .55], X, "#2a69be", "warningBlueA"), h(w.add(4), C, [
			.36,
			.43,
			.5
		], [.5, .55], X, "#2a69be", "warningBlueB");
		for (let e of [-.28, .28]) t([
			-1.01,
			l + .09,
			e
		], [
			4.08,
			.115,
			.073
		], Y, "alloy");
		for (let t of m(-2.87, .87, 14)) _(e, [
			t,
			l + .1,
			-.28
		], [
			t,
			l + .1,
			.28
		], .027, Y, "alloy", 8);
		t([
			-3.337,
			3.06,
			0
		], [
			.1,
			.2,
			2.11
		], n, "paint");
		let r = M(e), i = -3.406;
		r.skin([
			[
				i,
				2.96,
				-1.055
			],
			[
				i,
				2.96,
				1.055
			],
			[
				i,
				3.16,
				1.055
			],
			[
				i,
				3.16,
				-1.055
			]
		], qe, n, "paint"), O(r.add(), "FIRE RESCUE", {
			width: 1.76,
			height: .14,
			color: s,
			outward: qe,
			point: (e, t) => [
				i,
				2.987 + t,
				e
			]
		}), r.draw(), O(w.add(3), "FIRE RESCUE", {
			width: 1.2,
			height: .133,
			color: s,
			outward: X,
			point: (e, t) => C(-e / 1.05, .768 + t / 1.29)
		}), t([
			-2.91,
			1.64,
			-.45
		], [
			.52,
			1.01,
			.77
		], "#7e8d92", "alloy"), t([
			-3.18,
			1.8,
			-.43
		], [
			.09,
			.53,
			.66
		], J, "trim");
		for (let n of [
			-.64,
			-.41,
			-.18
		]) _(e, [
			-3.19,
			1.64,
			n
		], [
			-3.27,
			1.64,
			n
		], .052, Y, "alloy"), t([
			-3.234,
			1.92,
			n
		], [
			.023,
			.07,
			.071
		], "#e7ebe9", "plain");
		_(e, [
			-3.15,
			1.73,
			.48
		], [
			-2.64,
			1.73,
			.48
		], .295, "#534646", "rubber", 20), _(e, [
			-3.19,
			1.73,
			.48
		], [
			-3.14,
			1.73,
			.48
		], .319, Y, "alloy", 20), _(e, [
			-3.24,
			1.73,
			.48
		], [
			-3.18,
			1.73,
			.48
		], .11, "#935245", "plain");
	}
	for (let c of [-1, 1]) {
		let l = [
			0,
			0,
			c
		], d = c < 0 ? "doorFL" : "doorFR", f = c < 0 ? "trunk" : "doorRR", p = (e, t) => C(c * u(.65, .96, e), u(.31 + .12 * e, .46 + .17 * e, t));
		if (h(w.add(2), p, m(0, 1, 5), [
			0,
			.5,
			1
		], X, J, "trim"), h(w.add(3), p, m(.09, .92, 5), [
			.18,
			.52,
			.8
		], X, We, "headlamp"), r) {
			t([
				-1.07,
				1.21,
				c * 1.156
			], [
				4.26,
				.095,
				.025
			], "#f2cb48", "plain"), t([
				-1.07,
				1.27,
				c * 1.157
			], [
				4.26,
				.023,
				.024
			], s, "plain");
			for (let [e, n] of [
				[-2.48, 1.22],
				[-1.12, 1.26],
				[.21, 1.18]
			]) {
				t([
					e,
					1.984,
					c * 1.167
				], [
					n,
					1.35,
					.062
				], J, "trim"), t([
					e,
					1.984,
					c * 1.201
				], [
					n - .08,
					1.27,
					.026
				], "#798991", "alloy");
				for (let r of m(1.4, 2.56, 12)) t([
					e,
					r,
					c * 1.219
				], [
					n - .093,
					.019,
					.021
				], "#b9c3c4", "alloy");
				t([
					e,
					1.47,
					c * 1.235
				], [
					.22,
					.045,
					.05
				], J, "trim");
			}
			O(e, "FIRE RESCUE", {
				width: 2.94,
				height: .257,
				color: s,
				outward: l,
				point: (e, t) => [
					-1.04 + c * e,
					2.776 + t,
					c * 1.161
				]
			});
		} else t([
			-1.07,
			1.19,
			c * 1.156
		], [
			4.26,
			.083,
			.025
		], n, "paint"), t([
			-.99,
			2.82,
			c * 1.155
		], [
			3.58,
			.047,
			.021
		], "#aab5b5", "alloy");
		t([
			-1.07,
			2.12,
			c * 1.065
		], [
			4.42,
			2.1,
			.047
		], "#969d9d", "plain");
		for (let e of [
			-2.94,
			-1.01,
			.98
		]) t([
			e,
			1.01,
			c * 1.13
		], [
			.115,
			.06,
			.075
		], Ke, "headlamp");
		t([
			-3.38,
			.76,
			c * .9
		], [
			.13,
			.16,
			.32
		], J, "trim"), t([
			-3.455,
			.725,
			c * .9
		], [
			.026,
			.036,
			.251
		], Ge, "rearPosition"), t([
			-3.455,
			.785,
			c * .9
		], [
			.026,
			.041,
			.251
		], "#701824", "brakeLamp"), t([
			-3.323,
			2.2,
			c * 1.105
		], [
			.08,
			2.14,
			.08
		], Y, "alloy");
		let g = r ? 2.06 : 2.2;
		if (t([
			-3.32,
			g,
			c * .553
		], [
			.088,
			r ? 1.82 : 2.12,
			1.075
		], a, o, f), t([
			-3.377,
			g,
			c * .38
		], [
			.029,
			r ? 1.65 : 1.92,
			.04
		], Y, "alloy", f), t([
			-3.405,
			1.85,
			c * .27
		], [
			.045,
			.055,
			.18
		], J, "trim", f), t([
			-3.35,
			r ? 3.167 : 3.286,
			c * .56
		], [
			.089,
			.065,
			1.08
		], Y, "alloy"), r) for (let t of [
			1.23,
			1.46,
			1.69
		]) {
			let n = c * .089, r = c * 1.025;
			e([
				[
					-3.368,
					t,
					n
				],
				[
					-3.368,
					t + .18,
					r
				],
				[
					-3.368,
					t + .27,
					r
				],
				[
					-3.368,
					t + .09,
					n
				]
			], qe, "#f2cb48", "plain", void 0, f);
		}
		for (let t of [-1.78, 2.42]) {
			let n = .414;
			h(e, (e, r) => {
				let i = u(.479, .535, r);
				return [
					t + i * Math.cos(e),
					n + i * Math.sin(e),
					c * u(1.075, 1.11, r)
				];
			}, m(0, Math.PI, 14), [
				0,
				.35,
				1
			], l, J, "trim"), i(e, {
				x: t,
				side: c,
				trackZ: 1.069,
				radius: n,
				width: .245,
				segments: 24,
				spokes: 6
			}, t > 0);
		}
		h(e, (e, t) => [
			2.42 + .522 * Math.cos(e),
			u(.414 + .522 * Math.sin(e), 1.137, t),
			c * u(1.088, 1.043, t)
		], m(0, Math.PI, 14), [
			0,
			.35,
			.68,
			1
		], l, n, "paint"), e([
			[
				2.942,
				.414,
				c * 1.088
			],
			[
				3.18,
				.65,
				c * .994
			],
			C(c, .353),
			[
				2.942,
				1.137,
				c * 1.043
			]
		], l, n, "paint"), e([
			[
				1.61,
				.8,
				c * 1.01
			],
			[
				1.898,
				.64,
				c * 1.088
			],
			[
				1.898,
				1.137,
				c * 1.043
			],
			[
				1.61,
				1.135,
				c * 1.064
			]
		], l, n, "paint"), t([
			1.66,
			.72,
			c * .95
		], [
			.5,
			.148,
			.29
		], J, "trim"), t([
			1.6,
			.53,
			c * .97
		], [
			.32,
			.1,
			.24
		], Y, "alloy"), t([
			2.12,
			1.37,
			c * .46
		], [
			.42,
			.16,
			.45
		], "#424d56", "trim"), t([
			1.95,
			1.6,
			c * .46
		], [
			.11,
			.52,
			.42
		], "#424d56", "trim"), e([
			[
				1.3,
				1.125,
				c * 1.04
			],
			[
				1.6,
				1.125,
				c * 1.063
			],
			[
				1.6,
				2.81,
				c * .95
			],
			[
				1.3,
				2.81,
				c * .95
			]
		], l, n, "paint"), e([
			[
				1.61,
				1.135,
				c * 1.064
			],
			[
				3.06,
				1.135,
				c * 1.035
			],
			[
				3.15,
				1.97,
				c * 1.05
			],
			[
				1.61,
				1.97,
				c * 1.068
			]
		], l, n, "paint", void 0, d);
		let _ = (e, t) => [
			u(1.61, u(3.15, 2.82, t), e),
			u(1.97, 2.81, t),
			c * u(1.05, .95, t)
		], v = [
			0,
			.065,
			.3,
			.55,
			.75,
			.94,
			1
		];
		h(e, _, v, [0, .055], l, J, "trim", d), h(e, _, v, [.92, 1], l, n, "paint", d), h(e, _, [0, .065], [.055, .92], l, J, "trim", d), h(e, _, [.94, 1], [.055, .92], l, J, "trim", d), h(e, _, v.slice(1, -1), [
			.055,
			.3,
			.6,
			.92
		], l, Ue, "glass", d), e([
			[
				3.16,
				1.97,
				c * 1.05
			],
			x(c, 0),
			x(c, 1),
			[
				2.83,
				2.81,
				c * .95
			]
		], l, n, "paint"), e([
			[
				3.075,
				1.135,
				c * 1.035
			],
			C(c, .353),
			x(c, 0),
			[
				3.16,
				1.97,
				c * 1.05
			]
		], l, n, "paint"), t([
			1.83,
			1.86,
			c * 1.07
		], [
			.19,
			.048,
			.041
		], J, "trim", d), t([
			2.97,
			2.21,
			c * 1.15
		], [
			.14,
			.06,
			.28
		], J, "trim", d), t([
			3.01,
			2.15,
			c * 1.28
		], [
			.13,
			.28,
			.11
		], J, "trim", d);
	}
	w.draw();
}
//#endregion
//#region src/vehicles/additionalVehicleModels.ts
var Qe = {
	ambulance: {
		emit: (e, t, n, r) => ue(e, t, n, !0, r),
		palette: [
			"#e8ece8",
			"#e7e5d7",
			"#d9e3eb"
		],
		parts: B("van")
	},
	scooter: {
		emit: Ye,
		palette: [
			"#4c8b87",
			"#d2a347",
			"#a73f3e",
			"#d3d9d9",
			"#3b5376"
		]
	},
	boxTruck: {
		emit: (e, t, n, r) => Ze(e, t, n, !1, r),
		palette: [
			"#33776a",
			"#b46533",
			"#435d81",
			"#96504c",
			"#e3e1d8"
		],
		parts: Xe
	},
	fireEngine: {
		emit: (e, t, n, r) => Ze(e, t, n, !0, r),
		palette: [
			"#bc2529",
			"#a31f27",
			"#cf302b"
		],
		parts: Xe
	},
	carFerry: {
		emit: Be,
		palette: [
			"#22546c",
			"#26806c",
			"#964348",
			"#496473"
		],
		parts: ze
	},
	helicopter: {
		emit: He,
		palette: [
			"#bd482f",
			"#e4923b",
			"#287778",
			"#485e7a"
		]
	}
};
function $e(e) {
	return Object.hasOwn(Qe, e);
}
function et(e, t) {
	let n = Qe[e], r = n.palette.length, i = (((t | 0) - 1) % r + r) % r;
	return {
		emit: n.emit,
		paint: n.palette[i],
		parts: n.parts ?? []
	};
}
//#endregion
//#region src/vehicles/aircraftShape.ts
var tt = (e, t) => [
	e[0] - t[0],
	e[1] - t[1],
	e[2] - t[2]
], nt = (e, t) => [
	e[1] * t[2] - e[2] * t[1],
	e[2] * t[0] - e[0] * t[2],
	e[0] * t[1] - e[1] * t[0]
], rt = (e) => {
	let t = Math.hypot(...e) || 1;
	return [
		e[0] / t,
		e[1] / t,
		e[2] / t
	];
};
function it(e, t) {
	let n = Math.imul(e | 0, 374761393) + Math.imul(t | 0, 668265263) | 0;
	return n = Math.imul(n ^ n >>> 13, 1274126177), ((n ^ n >>> 16) >>> 0) / 4294967296;
}
var at = [
	"#1e4f82",
	"#b83632",
	"#1f6e6d",
	"#c77d24",
	"#2e3c52"
], ot = "#eeede6", st = "#c4ccd0", ct = "#cfd5d8", lt = "#161b21", ut = "#c8d0d4", dt = "#1d2c36";
function ft(e) {
	return e === 1 ? at[0] : at[Math.floor(it(e, 91) * at.length)];
}
function pt(e, t, n) {
	let r = ft(e), i = () => ({
		positions: [],
		normals: [],
		uvs: [],
		colors: [],
		indices: [],
		skipTangentGeneration: !0
	}), o = i(), s = i(), c = i();
	function l(e, t, n, r, i) {
		e.positions.push(t[0], t[1], t[2]), e.normals.push(n[0], n[1], n[2]), e.uvs.push(i, .5), e.colors.push(r[0], r[1], r[2], 1);
	}
	function u(e, t) {
		return t === "glass" ? {
			mesh: c,
			layer: "details"
		} : e === r && t === "paint" ? {
			mesh: s,
			layer: "paint"
		} : {
			mesh: o,
			layer: "details"
		};
	}
	let d = (e, n, r, i = "plain", o) => {
		let [s, c, d] = e, f = c.map((e, t) => e - s[t]), p = d.map((e, t) => e - s[t]), m = [
			f[1] * p[2] - f[2] * p[1],
			f[2] * p[0] - f[0] * p[2],
			f[0] * p[1] - f[1] * p[0]
		], h = Math.hypot(...m);
		if (h < 1e-7) return;
		let g = m.reduce((e, t, r) => e + t * n[r], 0) < 0, { mesh: _, layer: v } = u(r, i), y = _.positions.length / 3, b = v === "paint" ? [
			1,
			1,
			1
		] : t(r), x = a(i), S = rt(m.map((e) => e / h * (g ? -1 : 1)));
		e.forEach((e, t) => l(_, e, o?.[t] ?? S, b, x));
		for (let t = 1; t < e.length - 1; t++) _.indices.push(y, y + t + +!!g, y + t + +!g);
	}, f = (e, r, i, o = "plain") => {
		let { mesh: s, layer: c } = u(i, o), d = s.positions.length / 3, f = c === "paint" ? [
			1,
			1,
			1
		] : t(i), p = a(o);
		for (let t = 0; t < n.positions.length; t += 3) l(s, [
			e[0] + n.positions[t] * r[0],
			e[1] + n.positions[t + 1] * r[1],
			e[2] + n.positions[t + 2] * r[2]
		], n.normals.slice(t, t + 3), f, p);
		for (let e of n.indices) s.indices.push(d + e);
	};
	function p(e, t, n, r = 24) {
		let i = (n, r) => {
			let [i, a, o, s] = e[n];
			return [
				i,
				a + o * Math.sin(r),
				t + s * Math.cos(r)
			];
		}, a = (t, n) => {
			let r = Math.max(0, t - 1), a = Math.min(e.length - 1, t + 1), o = tt(i(a, n), i(r, n)), [, , s, c] = e[t];
			return rt(nt(o, [
				0,
				s * Math.cos(n),
				-c * Math.sin(n)
			]));
		};
		for (let t = 1; t < e.length; t++) {
			let o = (e[t - 1][0] + e[t][0]) * .5;
			for (let e = 0; e < r; e++) {
				let s = e * 2 * Math.PI / r, c = (e + 1) * 2 * Math.PI / r, l = (s + c) * .5, { color: u, finish: f } = n(o, l), p = [
					i(t - 1, s),
					i(t, s),
					i(t, c),
					i(t - 1, c)
				], m = [
					a(t - 1, s),
					a(t, s),
					a(t, c),
					a(t - 1, c)
				];
				d(p, a(t, l), u, f, m);
			}
		}
	}
	p([
		[
			-16.8,
			4.15,
			.22,
			.18
		],
		[
			-14.2,
			3.85,
			.85,
			.72
		],
		[
			-10.8,
			3.55,
			1.55,
			1.42
		],
		[
			-8.2,
			3.45,
			1.92,
			1.85
		],
		[
			10.2,
			3.45,
			1.92,
			1.85
		],
		[
			12.6,
			3.35,
			1.72,
			1.62
		],
		[
			14.4,
			3.12,
			1.28,
			1.18
		],
		[
			15.8,
			2.9,
			.72,
			.65
		],
		[
			16.6,
			2.78,
			.16,
			.14
		]
	], 0, (e, t) => {
		let n = Math.sin(t);
		return e > 12.6 && e < 14.3 && n > .22 && n < .72 ? {
			color: dt,
			finish: "glass"
		} : e < -10.8 ? {
			color: r,
			finish: "paint"
		} : n < -.18 ? {
			color: st,
			finish: "plain"
		} : n >= -.18 && n < -.02 ? {
			color: r,
			finish: "paint"
		} : {
			color: ot,
			finish: "plain"
		};
	}, 28);
	for (let e of [-1, 1]) {
		for (let t = 0; t < 22; t++) f([
			-7.2 + t * .78,
			3.92,
			e * 1.83
		], [
			.34,
			.42,
			.08
		], dt, "glass");
		f([
			10.5,
			3.65,
			e * 1.84
		], [
			.85,
			1.65,
			.06
		], "#cfd4d8", "alloy"), f([
			-8.4,
			3.65,
			e * 1.84
		], [
			.8,
			1.55,
			.06
		], "#cfd4d8", "alloy");
	}
	let m = (e, t, n, r, i, a, o, s, c, l, u, f = "plain") => {
		d([
			[
				e,
				n + i,
				r
			],
			[
				t,
				n + i * .4,
				r
			],
			[
				o,
				s + l * .4,
				c
			],
			[
				a,
				s + l,
				c
			]
		], [
			0,
			1,
			0
		], u, f), d([
			[
				e,
				n - i * .5,
				r
			],
			[
				a,
				s - l * .5,
				c
			],
			[
				o,
				s - l * .2,
				c
			],
			[
				t,
				n - i * .2,
				r
			]
		], [
			0,
			-1,
			0
		], st, "plain"), d([
			[
				e,
				n - i * .5,
				r
			],
			[
				e,
				n + i,
				r
			],
			[
				a,
				s + l,
				c
			],
			[
				a,
				s - l * .5,
				c
			]
		], [
			1,
			0,
			0
		], ut, "alloy");
	};
	for (let e of [-1, 1]) {
		m(3.4, -2.4, 2.35, e * 1.5, .36, -3.8, -6.2, 3.25, e * 15.2, .14, ct, "plain"), d([
			[
				-3.8,
				3.28,
				e * 15.2
			],
			[
				-6.2,
				3.24,
				e * 15.2
			],
			[
				-7.1,
				4.95,
				e * 15.95
			],
			[
				-5.6,
				4.95,
				e * 15.95
			]
		], [
			0,
			.25,
			e
		], r, "paint"), d([
			[
				-3.8,
				3.28,
				e * 15.2
			],
			[
				-5.6,
				4.95,
				e * 15.95
			],
			[
				-7.1,
				4.95,
				e * 15.95
			],
			[
				-6.2,
				3.24,
				e * 15.2
			]
		], [
			0,
			-.25,
			-e
		], r, "paint"), f([
			-4.8,
			3.3,
			e * 15.35
		], [
			.35,
			.16,
			.16
		], e < 0 ? "#e02a36" : "#2ad66a", e < 0 ? "tailLamp" : "headlamp"), m(-12.2, -15.4, 3.95, e * .65, .16, -15.6, -17.2, 4.25, e * 5.8, .08, ct, "plain");
		let t = e * 5.3;
		p([
			[
				-1,
				1.65,
				.55,
				.55
			],
			[
				.2,
				1.65,
				.88,
				.88
			],
			[
				2.6,
				1.65,
				.94,
				.94
			],
			[
				3.3,
				1.65,
				.86,
				.86
			]
		], t, (e) => ({
			color: e > 2.9 ? ut : e < -.3 ? "#394048" : r,
			finish: e > 2.9 || e < -.3 ? "alloy" : "paint"
		}), 18), f([
			3.1,
			1.65,
			t
		], [
			.22,
			1.35,
			1.35
		], lt, "trim"), f([
			1.1,
			2.38,
			t
		], [
			2.4,
			.72,
			.34
		], ct, "plain");
	}
	for (let e of [-1, 1]) d([
		[
			-10.2,
			4.85,
			e * .22
		],
		[
			-15.8,
			4.35,
			e * .18
		],
		[
			-17.4,
			10.1,
			e * .08
		],
		[
			-14.6,
			10.1,
			e * .08
		]
	], [
		0,
		0,
		e
	], r, "paint");
	d([
		[
			-10.2,
			4.85,
			-.22
		],
		[
			-10.2,
			4.85,
			.22
		],
		[
			-14.6,
			10.1,
			.08
		],
		[
			-14.6,
			10.1,
			-.08
		]
	], [
		1,
		.5,
		0
	], ut, "alloy"), f([
		12.2,
		1.05,
		0
	], [
		.22,
		1.55,
		.22
	], ut, "alloy"), f([
		12.4,
		1.45,
		0
	], [
		.18,
		.18,
		.22
	], "#f8f4e8", "headlamp");
	for (let e of [-1, 1]) y((e, t, n, r, i) => d(e, t, n, r, i), {
		x: 12.2,
		side: e,
		trackZ: .34,
		radius: .38,
		width: .2,
		segments: 20,
		spokes: 5
	}), f([
		-.6,
		1.35,
		e * 3.2
	], [
		.28,
		1.85,
		.28
	], ut, "alloy"), y((e, t, n, r, i) => d(e, t, n, r, i), {
		x: -.6,
		side: e,
		trackZ: 3.55,
		radius: .56,
		width: .28,
		segments: 22,
		spokes: 6
	}), y((e, t, n, r, i) => d(e, t, n, r, i), {
		x: -.6,
		side: e,
		trackZ: 2.95,
		radius: .56,
		width: .28,
		segments: 22,
		spokes: 6
	});
	return {
		model: {
			body: {
				details: o,
				paint: s,
				glass: c
			},
			parts: []
		},
		defaultPaint: r
	};
}
var mt = [
	"#347880",
	"#1e5b88",
	"#b53f36",
	"#c6882c",
	"#2d6e57"
];
function ht(e) {
	return e === 1 ? mt[0] : mt[Math.floor(it(e, 53) * mt.length)];
}
function gt(e, t, n) {
	let r = ht(e), i = "#e9e8db", o = "#becac5", s = "#33485c", c = () => ({
		positions: [],
		normals: [],
		uvs: [],
		colors: [],
		indices: [],
		skipTangentGeneration: !0
	}), l = c(), u = c(), d = c(), f = /* @__PURE__ */ new Map(), p = (e) => {
		let n = f.get(e);
		if (n) return n;
		let r = t(e);
		return f.set(e, r), r;
	}, m = (e, t, n, r = "plain", i) => {
		let o = r === "glass", s = !o && r === "paint", c = o ? d : s ? u : l, f = rt(nt(tt(e[1], e[0]), tt(e[2], e[0]))), m = f[0] * t[0] + f[1] * t[1] + f[2] * t[2] < 0, h = s ? [
			1,
			1,
			1
		] : p(n), g = c.positions.length / 3, _ = a(r);
		for (let t = 0; t < e.length; t++) {
			let n = m ? e.length - 1 - t : t, r = i?.[n] ?? (m ? [
				-f[0],
				-f[1],
				-f[2]
			] : f);
			c.positions.push(...e[n]), c.normals.push(...r), c.uvs.push(_, .5), c.colors.push(h[0], h[1], h[2], 1);
		}
		c.indices.push(g, g + 1, g + 2), e.length === 4 && c.indices.push(g, g + 2, g + 3);
	}, h = (e, t, r, i = "plain") => {
		let o = i === "glass", s = !o && i === "paint", c = o ? d : s ? u : l, f = s ? [
			1,
			1,
			1
		] : p(r), m = c.positions.length / 3, h = a(i);
		for (let r = 0; r < n.positions.length; r += 3) c.positions.push(e[0] + n.positions[r] * t[0], e[1] + n.positions[r + 1] * t[1], e[2] + n.positions[r + 2] * t[2]), c.normals.push(n.normals[r], n.normals[r + 1], n.normals[r + 2]), c.uvs.push(h, .5), c.colors.push(f[0], f[1], f[2], 1);
		for (let e of n.indices) c.indices.push(m + e);
	};
	function g(e, t, n, r = 24, i = []) {
		let a = [.../* @__PURE__ */ new Set([...Array.from({ length: r + 1 }, (e, t) => t * Math.PI * 2 / r), ...i])].sort((e, t) => e - t), o = (n, r) => {
			let [i, a, o, s] = e[n];
			return [
				i,
				a + o * Math.sin(r),
				t + s * Math.cos(r)
			];
		}, s = (t, n) => {
			let [, , r, i] = e[t];
			return rt(nt(tt(o(Math.min(t + 1, e.length - 1), n), o(Math.max(t - 1, 0), n)), [
				0,
				r * Math.cos(n),
				-i * Math.sin(n)
			]));
		};
		for (let t = 1; t < e.length; t++) for (let r = 1; r < a.length; r++) {
			let i = a[r - 1], c = a[r], l = (e[t][0] + e[t - 1][0]) * .5, u = (i + c) * .5, d = [
				[t - 1, i],
				[t, i],
				[t, c],
				[t - 1, c]
			], { color: f, finish: p } = n(l, u);
			m(d.map(([e, t]) => o(e, t)), s(t, u), f, p, d.map(([e, t]) => s(e, t)));
		}
		for (let r of [0, e.length - 1]) {
			let [i, s] = e[r], { color: c, finish: l } = n(i, 0);
			for (let e = 1; e < a.length; e++) m([
				[
					i,
					s,
					t
				],
				o(r, a[e - 1]),
				o(r, a[e])
			], [
				r ? 1 : -1,
				0,
				0
			], c, l);
		}
	}
	let _ = [
		[
			-6.05,
			2.22,
			.06,
			.08
		],
		[
			-5.6,
			2.1,
			.33,
			.28
		],
		[
			-4.8,
			1.9,
			.55,
			.53
		],
		[
			-3.65,
			1.71,
			.8,
			.8
		],
		[
			-2.8,
			1.63,
			.94,
			.96
		],
		[
			1.6,
			1.64,
			1.03,
			1
		],
		[
			2.35,
			1.62,
			1.01,
			.97
		],
		[
			2.85,
			1.6,
			.88,
			.89
		],
		[
			3.6,
			1.43,
			.61,
			.69
		],
		[
			4.65,
			1.37,
			.42,
			.45
		],
		[
			5.08,
			1.33,
			.11,
			.15
		]
	], v = Array.from({ length: 5 }, (e, t) => [-2.72 + t * .96, -2.14 + t * .96]), b = _.slice();
	for (let e of v.flat()) {
		let t = _.findIndex((t) => t[0] >= e), n = _[t - 1], r = _[t], i = (e - n[0]) / (r[0] - n[0]);
		b.push([
			e,
			n[1] + (r[1] - n[1]) * i,
			n[2] + (r[2] - n[2]) * i,
			n[3] + (r[3] - n[3]) * i
		]);
	}
	b.sort((e, t) => e[0] - t[0]), g(b, 0, (e, t) => {
		let n = Math.sin(t), a = Math.min(t, Math.PI - t);
		return e > 2.36 && e < 3.65 && n > .24 && n < .98 || a > .035 && a < .46 && v.some(([t, n]) => e > t && e < n) ? {
			color: dt,
			finish: "glass"
		} : n < -.43 ? {
			color: o,
			finish: "plain"
		} : n < -.22 ? {
			color: r,
			finish: "paint"
		} : {
			color: i,
			finish: "plain"
		};
	}, 24, [
		.035,
		.46,
		Math.PI - .46,
		Math.PI - .035
	]), h([
		-.2,
		1.12,
		0
	], [
		5.4,
		.08,
		1.5
	], "#404850", "trim"), h([
		2.85,
		1.55,
		0
	], [
		.55,
		.36,
		1.28
	], "#232a32", "trim");
	for (let e of [-1, 1]) {
		h([
			2.25,
			1.48,
			e * .36
		], [
			.36,
			.62,
			.38
		], s, "plain");
		for (let t = 0; t < 4; t++) h([
			-2.25 + t * .96,
			1.46,
			e * .42
		], [
			.32,
			.56,
			.36
		], s, "plain");
	}
	let x = [
		[1, 0],
		[.91, .07],
		[.63, .105],
		[.21, .067],
		[0, .012],
		[.25, -.024],
		[.68, -.033],
		[.93, -.027]
	];
	function S(e, t, n) {
		let a = (e, n) => {
			let [r, i, a, o, s] = e, [c, l] = x[n];
			return [
				i - a * (1 - c),
				o + l * s,
				t * r
			];
		};
		for (let s = 1; s < e.length; s++) for (let c = 0; c < x.length; c++) {
			let l = (c + 1) % x.length, u = c < 4, d = [
				c === 0 ? .25 : c === 4 ? -.3 : 0,
				u ? 1 : -1,
				t * .02
			];
			m([
				a(e[s - 1], c),
				a(e[s], c),
				a(e[s], l),
				a(e[s - 1], l)
			], d, n ? r : u ? i : o, n ? "paint" : "plain");
		}
		let s = e[e.length - 1];
		for (let e = 1; e < x.length - 1; e++) m([
			a(s, 0),
			a(s, e),
			a(s, e + 1)
		], [
			0,
			0,
			t
		], n ? r : "#b75a47", n ? "paint" : "plain");
	}
	let C = [
		[
			.35,
			1.04,
			2.58,
			2.55,
			2.52
		],
		[
			2.75,
			1.02,
			2.48,
			2.56,
			2.28
		],
		[
			5.78,
			.68,
			1.64,
			2.72,
			1.42
		],
		[
			7.33,
			.18,
			1.03,
			2.82,
			1
		],
		[
			7.52,
			-.09,
			.55,
			2.83,
			.58
		]
	], w = [
		[
			.16,
			-4.14,
			1.75,
			2.12,
			1.1
		],
		[
			2.24,
			-4.66,
			1.1,
			2.24,
			.65
		],
		[
			2.63,
			-4.92,
			.56,
			2.27,
			.43
		]
	];
	for (let e of [-1, 1]) S(C, e, !1), S(w, e, !0), h([
		.1,
		2.84,
		e * 7.52
	], [
		.16,
		.1,
		.14
	], e < 0 ? "#d63b30" : "#2eb86a", e < 0 ? "tailLamp" : "headlamp");
	let T = [
		[-5.92, 1.98],
		[-3.93, 2.06],
		[-4.83, 4.09],
		[-5.61, 4.21],
		[-5.73, 3.87]
	];
	for (let e of [-1, 1]) {
		let t = T.map(([t, n]) => [
			t,
			n,
			e * (n > 3 ? .07 : .17)
		]);
		for (let n = 1; n < t.length - 1; n++) m([
			t[0],
			t[n],
			t[n + 1]
		], [
			0,
			0,
			e
		], r, "paint");
	}
	for (let e = 0; e < T.length; e++) {
		let [t, n] = T[e], [r, i] = T[(e + 1) % T.length], a = n > 3 ? .07 : .17, o = i > 3 ? .07 : .17;
		m([
			[
				t,
				n,
				a
			],
			[
				r,
				i,
				o
			],
			[
				r,
				i,
				-o
			],
			[
				t,
				n,
				-a
			]
		], [
			i - n,
			t - r,
			0
		], ut, "alloy");
	}
	h([
		-5.22,
		4.22,
		0
	], [
		.14,
		.12,
		.1
	], "#d63b30", "tailLamp");
	function E(e, t, n, r, i = "alloy") {
		let a = rt(tt(t, e)), o = rt(nt(a, Math.abs(a[1]) > .85 ? [
			1,
			0,
			0
		] : [
			0,
			1,
			0
		])), s = nt(a, o), c = (e, t) => {
			let r = Math.cos(t * Math.PI / 4) * n, i = Math.sin(t * Math.PI / 4) * n;
			return [
				e[0] + r * o[0] + i * s[0],
				e[1] + r * o[1] + i * s[1],
				e[2] + r * o[2] + i * s[2]
			];
		};
		for (let n = 0; n < 8; n++) m([
			c(e, n),
			c(t, n),
			c(t, n + 1),
			c(e, n + 1)
		], tt(c(e, n), e), r, i);
	}
	for (let e of [-1, 1]) {
		let t = 2.66 * e;
		g([
			[
				-1.65,
				2.49,
				.09,
				.11
			],
			[
				-.75,
				2.38,
				.45,
				.49
			],
			[
				.63,
				2.31,
				.52,
				.55
			],
			[
				1.65,
				2.27,
				.43,
				.45
			],
			[
				1.94,
				2.27,
				.22,
				.25
			],
			[
				2.14,
				2.27,
				.07,
				.09
			]
		], t, (e, t) => e > 1.85 ? {
			color: ut,
			finish: "alloy"
		} : Math.sin(t) < -.3 ? {
			color: o,
			finish: "plain"
		} : {
			color: i,
			finish: "plain"
		}, 16);
		for (let e = 0; e < 3; e++) {
			let n = 2 * Math.PI * e / 3 + .18, r = (e, r) => [
				2.03,
				2.27 + e * Math.cos(n) - r * Math.sin(n),
				t + e * Math.sin(n) + r * Math.cos(n)
			];
			m([
				r(.16, -.055),
				r(.83, -.075),
				r(.92, .04),
				r(.22, .085)
			], [
				1,
				0,
				0
			], lt, "trim"), m([
				r(.83, -.075),
				r(1, -.04),
				r(1.03, .015),
				r(.92, .04)
			], [
				1,
				0,
				0
			], "#e6c967", "plain");
		}
		E([
			-.15,
			.98,
			e * .82
		], [
			-.15,
			2.52,
			e * 2.55
		], .048, ut, "alloy"), E([
			-.41,
			.91,
			e * .55
		], [
			-.53,
			.36,
			e * 1.34
		], .073, ut, "alloy"), y((e, t, n, r, i) => m(e, t, n, r, i), {
			x: -.53,
			side: e,
			trackZ: 1.46,
			radius: .35,
			width: .23,
			segments: 20,
			spokes: 5
		});
	}
	return E([
		3.1,
		.91,
		0
	], [
		3.29,
		.26,
		0
	], .075, ut, "alloy"), h([
		3.26,
		.72,
		0
	], [
		.14,
		.14,
		.14
	], "#f8f4e8", "headlamp"), y((e, t, n, r, i) => m(e, t, n, r, i), {
		x: 3.29,
		side: 1,
		trackZ: .105,
		radius: .26,
		width: .21,
		segments: 18,
		spokes: 5
	}), {
		model: {
			body: {
				details: l,
				paint: u,
				glass: d
			},
			parts: []
		},
		defaultPaint: r
	};
}
//#endregion
//#region src/vehicles/passengerShape.ts
var Z = (e, t, n) => e + (t - e) * n, _t = (e) => {
	let t = Math.hypot(...e) || 1;
	return [
		e[0] / t,
		e[1] / t,
		e[2] / t
	];
}, vt = (e, t) => [
	t[0] - e[0],
	t[1] - e[1],
	t[2] - e[2]
], yt = (e, t) => [
	e[1] * t[2] - e[2] * t[1],
	e[2] * t[0] - e[0] * t[2],
	e[0] * t[1] - e[1] * t[0]
], bt = (e) => [...new Set(e)].sort((e, t) => e - t);
function xt(e, t) {
	let n = Math.imul(e | 0, 374761393) + Math.imul(t | 0, 668265263) | 0;
	return n = Math.imul(n ^ n >>> 13, 1274126177), ((n ^ n >>> 16) >>> 0) / 4294967296;
}
function St(e) {
	let t = 1;
	return () => xt(e, t++);
}
function Ct(e, t) {
	let n = e.findIndex((e) => e[0] >= t), r = Math.max(0, n < 0 ? e.length - 2 : n - 1), i = e[r], a = e[r + 1], o = a[0] - i[0], s = Math.min(1, Math.max(0, (t - i[0]) / o)), c = (t, n) => {
		let r = e[Math.max(0, t - 1)], i = e[t], a = e[Math.min(t + 1, e.length - 1)], o = r === i ? (a[n] - i[n]) / (a[0] - i[0]) : (i[n] - r[n]) / (i[0] - r[0]), s = a === i ? o : (a[n] - i[n]) / (a[0] - i[0]);
		return o * s > 0 ? 2 * o * s / (o + s) : 0;
	};
	return i.slice(1).map((e, t) => {
		let n = s * (1 - s), i = t + 1;
		return Z(e, a[i], s * s * (3 - 2 * s)) + o * n * ((1 - s) * c(r, i) - s * c(r + 1, i));
	});
}
var wt = [
	[
		-2.41,
		.28,
		.845,
		.88,
		.74
	],
	[
		-2.34,
		.245,
		.895,
		.932,
		.835
	],
	[
		-2.22,
		.228,
		.925,
		.968,
		.895
	],
	[
		-1.96,
		.215,
		.938,
		.988,
		.932
	],
	[
		-1.46,
		.208,
		.932,
		.984,
		.946
	],
	[
		-.9,
		.205,
		.92,
		.97,
		.928
	],
	[
		-.18,
		.206,
		.908,
		.958,
		.916
	],
	[
		.72,
		.206,
		.902,
		.956,
		.926
	],
	[
		1.32,
		.212,
		.888,
		.944,
		.944
	],
	[
		1.78,
		.22,
		.848,
		.902,
		.932
	],
	[
		2.12,
		.232,
		.798,
		.85,
		.902
	],
	[
		2.29,
		.244,
		.752,
		.802,
		.848
	],
	[
		2.39,
		.258,
		.706,
		.752,
		.775
	],
	[
		2.44,
		.272,
		.668,
		.708,
		.695
	]
], Tt = {
	sedan: [
		[
			-2.04,
			.975,
			.855,
			.89
		],
		[
			-1.82,
			1.095,
			.785,
			.895
		],
		[
			-1.5,
			1.248,
			.72,
			.9
		],
		[
			-1.12,
			1.388,
			.682,
			.9
		],
		[
			-.65,
			1.454,
			.668,
			.9
		],
		[
			-.12,
			1.464,
			.668,
			.9
		],
		[
			.32,
			1.432,
			.674,
			.9
		],
		[
			.64,
			1.285,
			.73,
			.9
		],
		[
			.92,
			1.09,
			.81,
			.9
		],
		[
			1.14,
			.945,
			.885,
			.9
		]
	],
	wagon: [
		[
			-2.26,
			.96,
			.84,
			.89
		],
		[
			-2.14,
			1.18,
			.77,
			.895
		],
		[
			-1.96,
			1.39,
			.71,
			.9
		],
		[
			-1.62,
			1.475,
			.692,
			.9
		],
		[
			-1.08,
			1.495,
			.685,
			.9
		],
		[
			-.35,
			1.495,
			.68,
			.9
		],
		[
			.32,
			1.462,
			.682,
			.9
		],
		[
			.64,
			1.3,
			.735,
			.9
		],
		[
			.92,
			1.095,
			.812,
			.9
		],
		[
			1.14,
			.948,
			.885,
			.9
		]
	],
	hatchback: [
		[
			-2.22,
			.96,
			.83,
			.885
		],
		[
			-2.08,
			1.19,
			.76,
			.89
		],
		[
			-1.84,
			1.405,
			.705,
			.895
		],
		[
			-1.42,
			1.482,
			.685,
			.895
		],
		[
			-.82,
			1.495,
			.678,
			.895
		],
		[
			-.15,
			1.485,
			.675,
			.895
		],
		[
			.34,
			1.448,
			.68,
			.895
		],
		[
			.66,
			1.295,
			.732,
			.895
		],
		[
			.92,
			1.095,
			.81,
			.895
		],
		[
			1.14,
			.948,
			.88,
			.895
		]
	],
	suv: [
		[
			-2.28,
			1.08,
			.85,
			.91
		],
		[
			-2.16,
			1.34,
			.785,
			.915
		],
		[
			-1.98,
			1.615,
			.73,
			.92
		],
		[
			-1.6,
			1.695,
			.715,
			.92
		],
		[
			-.95,
			1.715,
			.708,
			.92
		],
		[
			-.2,
			1.715,
			.705,
			.92
		],
		[
			.38,
			1.675,
			.71,
			.92
		],
		[
			.7,
			1.46,
			.76,
			.92
		],
		[
			.96,
			1.23,
			.83,
			.92
		],
		[
			1.16,
			1.06,
			.895,
			.92
		]
	],
	coupe: [
		[
			-2.12,
			.935,
			.84,
			.92
		],
		[
			-1.88,
			1.035,
			.77,
			.925
		],
		[
			-1.52,
			1.165,
			.705,
			.93
		],
		[
			-1.12,
			1.285,
			.662,
			.93
		],
		[
			-.64,
			1.335,
			.648,
			.93
		],
		[
			-.14,
			1.338,
			.648,
			.93
		],
		[
			.24,
			1.305,
			.658,
			.93
		],
		[
			.58,
			1.185,
			.72,
			.93
		],
		[
			.88,
			1.03,
			.805,
			.93
		],
		[
			1.12,
			.915,
			.89,
			.93
		]
	],
	luxury: [
		[
			-2.06,
			.985,
			.865,
			.91
		],
		[
			-1.84,
			1.115,
			.795,
			.915
		],
		[
			-1.52,
			1.275,
			.73,
			.92
		],
		[
			-1.14,
			1.418,
			.692,
			.92
		],
		[
			-.62,
			1.482,
			.68,
			.92
		],
		[
			-.08,
			1.488,
			.678,
			.92
		],
		[
			.38,
			1.455,
			.684,
			.92
		],
		[
			.7,
			1.305,
			.74,
			.92
		],
		[
			.96,
			1.105,
			.82,
			.92
		],
		[
			1.16,
			.955,
			.895,
			.92
		]
	]
}, Et = [
	"#889198",
	"#445f74",
	"#a54c3e",
	"#e0ded5",
	"#2f373e",
	"#4c6d61",
	"#7a6a5e",
	"#b58d52"
];
function Dt(e, t, n = "civil", r) {
	let i = St(t + e.charCodeAt(0) * 97), a = e === "suv", o = e === "hatchback", s = e === "wagon", c = e === "coupe", l = e === "luxury", u = t === 1 ? 0 : 1, d = (e) => (i() * 2 - 1) * e * u, f = o ? .9 : s ? 1.02 : a ? .99 : c ? .97 : l ? 1.09 : 1, p = a ? 1.04 : o ? .97 : c ? 1.06 : l ? 1.04 : 1, m = f * (1 + d(.032)), h = p * (1 + d(.025)), g = a ? .11 + d(.018) : c ? -.028 + d(.008) : d(.01), _ = a ? .115 : c ? -.025 : .01, v = (a ? .39 : o ? .33 : c ? .36 : l ? .365 : .345) * (1 + d(.025)), y = v + (a ? .11 : c ? .092 : .1), b = [
		5,
		6,
		7,
		10
	], x = t === 1 ? l ? 10 : c ? 7 : 5 : b[Math.floor(i() * b.length)], S = t === 1 ? l : i() < (l || c ? .65 : .35), C = t === 1 ? c : i() < (c ? .7 : l ? .15 : .38), w = t === 1 || i() < .72, T = s || a, E = o || s || a, D = c, O = c || l, k = (l ? 1.12 : c ? 1.08 : 1) + d(.08), ee = n === "taxi" ? "#eeaf37" : n === "police" ? "#f4f4ed" : t === 1 ? e === "sedan" ? "#889198" : e === "wagon" ? "#5e6b73" : e === "hatchback" ? "#a54c3e" : e === "coupe" ? "#b5282c" : e === "luxury" ? "#1f2a38" : "#4c6d61" : Et[Math.floor(i() * Et.length)];
	return {
		family: e,
		livery: n,
		seed: t,
		twoDoor: c,
		scaleX: m,
		scaleZ: h,
		liftY: g,
		bodyLiftY: _,
		wheelRadius: v,
		archRadius: y,
		spokes: x,
		panoramicRoof: S,
		darkTrim: C,
		fullTailBar: w,
		roofRails: T,
		rearSpoiler: E,
		sportWing: D,
		quadExhaust: O,
		grilleWidthScale: k,
		paint: r || ee
	};
}
function Ot(e) {
	let { family: t, scaleX: n, scaleZ: r, liftY: i, bodyLiftY: a } = e, o = wt.map(([e, t, o, s, c]) => [
		e * n,
		t + i,
		o + a,
		s + a,
		c * r
	]), s = Tt[t].map(([e, t, a, o]) => [
		e * n,
		t + i * .45,
		a * r,
		o * r
	]), c = [-1.45 * n, 1.45 * n], l = e.twoDoor, u = -.942 * n, d = -.233 * n, f = (l ? -.58 : -.227) * n, p = .84 * n, m = s[0][0], h = s.at(-1)[0], g = o[0][0], _ = t === "sedan" || t === "coupe" || t === "luxury", v = _ ? -1.96 * n : s[2][0], y = .64 * r, b = _ ? .975 + a : s[2][1] - .02;
	return {
		bodyStations: o,
		cabinStations: s,
		axles: c,
		rearDoorX0: u,
		rearDoorX1: d,
		frontDoorX0: f,
		frontDoorX1: p,
		cabinStart: m,
		cabinEnd: h,
		trunkX0: g,
		trunkX1: v,
		trunkHalfZ: y,
		partSpecs: [
			{
				id: "doorFL",
				label: "Front Left Door",
				group: "doors",
				pivot: [
					p,
					.56 + a,
					-.91 * r
				],
				axis: [
					0,
					1,
					0
				],
				maxAngle: -1.06
			},
			{
				id: "doorFR",
				label: "Front Right Door",
				group: "doors",
				pivot: [
					p,
					.56 + a,
					.91 * r
				],
				axis: [
					0,
					1,
					0
				],
				maxAngle: 1.06
			},
			...l ? [] : [{
				id: "doorRL",
				label: "Rear Left Door",
				group: "doors",
				pivot: [
					d,
					.56 + a,
					-.905 * r
				],
				axis: [
					0,
					1,
					0
				],
				maxAngle: -1.02
			}, {
				id: "doorRR",
				label: "Rear Right Door",
				group: "doors",
				pivot: [
					d,
					.56 + a,
					.905 * r
				],
				axis: [
					0,
					1,
					0
				],
				maxAngle: 1.02
			}],
			{
				id: "trunk",
				label: _ ? "Trunk Lid" : "Tailgate",
				group: "trunk",
				pivot: [
					v,
					b,
					0
				],
				axis: [
					0,
					0,
					1
				],
				maxAngle: -1.14
			}
		]
	};
}
var kt = "#1e2329", Q = "#15191e", At = "#1b1f24", jt = "#2c3138", Mt = "#1d2c36", Nt = "#162028", Pt = "#1e2126", Ft = "#c4ccd0";
function It(e, t, n, r = v) {
	let { bodyStations: i, cabinStations: a, axles: o, rearDoorX0: s, rearDoorX1: c, frontDoorX0: l, frontDoorX1: u, cabinStart: d, cabinEnd: f, trunkX0: p, trunkX1: m, trunkHalfZ: h } = Ot(n), { family: g, livery: _, twoDoor: y, scaleX: b, scaleZ: x, liftY: S, bodyLiftY: C, wheelRadius: w, archRadius: T, spokes: E, panoramicRoof: D, darkTrim: k, fullTailBar: ee, roofRails: A, rearSpoiler: j, sportWing: te, quadExhaust: ne, grilleWidthScale: re, paint: N } = n, P = g === "sedan" || g === "coupe" || g === "luxury", F = k ? "#363e47" : Ft, I = k ? "trim" : "alloy", L = [
		0,
		.13,
		.17,
		.36,
		.58,
		.74,
		.84,
		.93,
		1
	], R = [
		0,
		.08,
		.17,
		.28,
		.52,
		.76,
		1
	], ie = y ? [[l - .006, l], [u, u + .006]] : [
		[s - .006, s],
		[c, l],
		[u, u + .006]
	], ae = y ? [[-.42 * b, -.28 * b]] : [[-.82 * b, -.68 * b], [.02 * b, .16 * b]], oe = (e, t) => e > l && e < u ? t < 0 ? "doorFL" : "doorFR" : !y && e > s && e < c ? t < 0 ? "doorRL" : "doorRR" : "body", z = /* @__PURE__ */ new Map(), se = /* @__PURE__ */ new Map(), ce = (e, t, n) => {
		let r = t.get(n);
		return r || (r = Ct(e, n), t.set(n, r)), r;
	}, B = (e) => ce(i, z, e), V = (e) => ce(a, se, e), H = (e, t, n) => {
		let [r, i, , a] = B(e), s = Math.sin(t * Math.PI) * .032, c = Math.min(...o.map((t) => Math.abs(t - e))), l = c < T * 1.32 ? (1 - c / (T * 1.32)) ** 2 * .024 * Math.sin(t * Math.PI * .85) : 0, u = t < .24 ? ((.24 - t) / .24) ** 2 * .042 : 0, d = t > .76 ? ((t - .76) / .24) ** 2 * .022 : 0, f = a * (.952 + .07 * t - .022 * t * t) + s + l - u - d;
		return [
			e,
			Z(r, i, t),
			n * f
		];
	}, le = (e, t, n) => {
		let [, r, i, a] = B(e), o = a - .022, s = t * Math.PI / 2;
		return [
			e,
			Z(r, i, Math.sin(s) ** .85),
			n * o * Math.cos(s)
		];
	}, ue = (e) => {
		let t = Math.min(...o.map((t) => Math.abs(t - e)));
		if (t >= T) return 0;
		let [n, r] = B(e), i = w * 2 + .075;
		return Math.min(.88, (i - n) * Math.sqrt(1 - (t / T) ** 2) / (r - n));
	};
	function de(t, n, r, i, a, o, s, c, l, u, d = "body") {
		let f = [
			[n, i],
			[r, a],
			[r, o],
			[n, s]
		], p = f.map(([e, n]) => {
			let r = yt(vt(t(e - .003, n, c), t(e + .003, n, c)), vt(t(e, Math.max(0, n - .004), c), t(e, Math.min(1, n + .004), c)));
			return _t([
				c * r[0],
				c * r[1],
				c * r[2]
			]);
		});
		e(f.map(([e, n]) => t(e, n, c)), p[0], l, u, p, d);
	}
	let fe = o.map((e) => Array.from({ length: 13 }, (t, n) => e - T * Math.cos(n * Math.PI / 12))), pe = i[0][0], me = i.at(-1)[0], he = bt([
		...i.map((e) => e[0]),
		...Array.from({ length: 19 }, (e, t) => Z(pe, me, (t + 1) / 20)),
		...fe.flat(),
		...ie.flat(),
		...ae.flat(),
		d,
		m,
		f
	]), ge = -1.25 * b, _e = 1.02 * b;
	for (let t of [-1, 1]) {
		for (let n = 1; n < he.length; n++) {
			let r = he[n - 1], i = he[n], a = (r + i) * .5, c = ue(r), l = ue(i), v = ie.some(([e, t]) => e < a && a < t), y = ae.some(([e, t]) => e < a && a < t), b = oe(a, t), S = a > o[0] + T && a < o[1] - T;
			for (let n = 1; n < L.length; n++) {
				let [o, d] = [L[n - 1], L[n]], f = n === 1 || g === "suv" && n === 2, p = n === 2 && S && g !== "suv", m = v && n >= 3 && n < L.length - 1, h = y && n === 7, x = n <= 2 ? "body" : b, C = _ === "police" && n >= 4 && n <= 6 && a > ge && a < _e, w = _ === "taxi" && n === 5 && a > s && a < u, T = f ? Q : p ? F : h ? "#7a848a" : m ? "#59626a" : C ? "#1f5b99" : w ? "#26282b" : N, E = f ? "trim" : p ? I : h ? "alloy" : C || w ? "paint" : void 0;
				if (de(H, r, i, Z(c, 1, o), Z(l, 1, o), Z(l, 1, d), Z(c, 1, d), t, T, E, x), x !== "body" && n >= 3) {
					let n = H(r, Z(c, 1, o), t), a = H(i, Z(l, 1, o), t), s = H(i, Z(l, 1, d), t), u = H(r, Z(c, 1, d), t), f = (e) => [
						e[0],
						e[1],
						e[2] - t * .055
					];
					e([
						f(n),
						f(u),
						f(s),
						f(a)
					], [
						0,
						0,
						-t
					], At, "trim", void 0, x);
				}
			}
			if (!(a > d && a < f)) for (let n = 1; n < R.length; n++) {
				let o = R[n - 1], s = R[n], c = le(a, (o + s) * .5, t), l = Math.abs(c[2]), u = P && a >= p && a <= m && l <= h;
				if (de(le, r, i, o, o, s, s, t, N, void 0, u ? "trunk" : "body"), u) {
					let n = le(r, o, t), a = le(i, o, t), c = le(i, s, t), l = le(r, s, t), u = (e) => [
						e[0],
						e[1] - .028,
						e[2]
					];
					e([
						u(n),
						u(l),
						u(c),
						u(a)
					], [
						0,
						-1,
						0
					], At, "trim", void 0, "trunk");
				}
			}
			let C = H(r, c, t), w = H(i, l, t);
			if (o.some((e) => Math.abs(a - e) < T)) {
				let n = (e) => [
					e[0],
					e[1] + .015,
					e[2] - t * .038
				], r = n(C), i = n(w);
				e([
					C,
					w,
					i,
					r
				], [
					0,
					-1,
					t
				], Q, "trim", void 0, "body"), e([
					r,
					i,
					[
						i[0],
						i[1] + .014,
						t * .52 * x
					],
					[
						r[0],
						r[1] + .014,
						t * .52 * x
					]
				], [
					0,
					-1,
					0
				], Pt, "rubber", void 0, "body");
			} else e([
				C,
				w,
				[
					i,
					w[1],
					0
				],
				[
					r,
					C[1],
					0
				]
			], [
				0,
				-1,
				0
			], kt, "trim", void 0, "body");
		}
		for (let n of o) r((t, n, r, i, a) => e(t, n, r, i, a, "body"), {
			x: n,
			side: t,
			trackZ: .895 * x,
			radius: w,
			width: g === "suv" ? .255 : .235,
			segments: 28,
			spokes: E
		}, n > 0);
		if (_ === "police") {
			let n = (l + u) / 2;
			O(e, "POLICE", {
				width: (u - l) * .88,
				height: 1,
				color: "#fffdf3",
				outward: [
					0,
					0,
					t
				],
				part: t < 0 ? "doorFL" : "doorFR",
				point: (e, r) => {
					let i = n + t * e, a = H(i, Z(ue(i), 1, .43 + r * .32), t);
					return a[2] += t * .014, a;
				}
			});
		}
		let n = y ? [[
			l,
			u,
			t < 0 ? "doorFL" : "doorFR"
		]] : [[
			l,
			u,
			t < 0 ? "doorFL" : "doorFR"
		], [
			s,
			c,
			t < 0 ? "doorRL" : "doorRR"
		]];
		for (let [r, i, a] of n) for (let [n, o] of [[r, -1], [i, 1]]) {
			let r = H(n, Z(ue(n), 1, L[2]), t), i = H(n, 1, t), s = [
				r[0],
				r[1],
				r[2] - t * .055
			];
			e([
				r,
				i,
				[
					i[0],
					i[1],
					i[2] - t * .055
				],
				s
			], [
				o,
				0,
				0
			], At, "trim", void 0, a);
		}
	}
	let U = "#3d444d", ve = "#262c33";
	t([
		0,
		.225 + S,
		0
	], [
		4.38 * b,
		.065,
		1.06 * x
	], kt, "trim", "body"), t([
		-.1 * b,
		.33 + C,
		0
	], [
		2.25 * b,
		.06,
		1.54 * x
	], At, "trim", "body"), t([
		-.12 * b,
		.48 + C,
		0
	], [
		1.78 * b,
		.24,
		.26
	], ve, "trim", "body"), t([
		.74 * b,
		.8 + C,
		0
	], [
		.5 * b,
		.26,
		1.56 * x
	], ve, "trim", "body"), t([
		.52 * b,
		.94 + C,
		0
	], [
		.05,
		.16,
		.32
	], "#2b4252", "alloy", "body"), t([
		.54 * b,
		.9 + C,
		-.39 * x
	], [
		.05,
		.31,
		.31
	], "#444c56", "trim", "body"), t([
		.56 * b,
		.9 + C,
		-.39 * x
	], [
		.06,
		.11,
		.11
	], "#7b848c", "alloy", "body");
	for (let e of [-1, 1]) t([
		.06 * b,
		.5 + C,
		e * .39 * x
	], [
		.5,
		.14,
		.48
	], jt, "trim", "body"), t([
		-.17 * b,
		.82 + C,
		e * .39 * x
	], [
		.15,
		.56,
		.46
	], U, "trim", "body"), t([
		-.2 * b,
		1.16 + C,
		e * .39 * x
	], [
		.11,
		.18,
		.24
	], U, "trim", "body");
	t([
		-.76 * b,
		.52 + C,
		0
	], [
		.48,
		.16,
		1.46 * x
	], jt, "trim", "body"), t([
		-1.02 * b,
		.84 + C,
		0
	], [
		.16,
		.56,
		1.46 * x
	], U, "trim", "body");
	for (let e of [
		-.46,
		0,
		.46
	]) t([
		-1.05 * b,
		1.15 + C,
		e * x
	], [
		.1,
		.15,
		.22
	], U, "trim", "body");
	t([
		-1.92 * b,
		.46 + C,
		0
	], [
		.56 * b,
		.06,
		1.24 * x
	], At, "trim", "body"), t([
		-1.62 * b,
		.68 + C,
		0
	], [
		.08,
		.42,
		1.26 * x
	], At, "trim", "body");
	for (let e of [-1, 1]) t([
		-1.92 * b,
		.62 + C,
		e * .6 * x
	], [
		.54 * b,
		.32,
		.06
	], At, "trim", "body");
	function ye(n, r) {
		let i = M(e), a = [...L.map((e) => H(n, e, 1)), ...R.slice(1).map((e) => le(n, e, 1))], o = (e) => {
			let t = a.findIndex((t) => t[1] >= e);
			if (t <= 0) return a[t === 0 ? 0 : a.length - 1][2];
			let n = a[t - 1], r = a[t];
			return Z(n[2], r[2], (e - n[1]) / (r[1] - n[1]));
		}, s = r > 0, [c, l] = B(n), u = (c + l) * .5, d = C, f = (e, t) => {
			let i = Math.max(.2, o(e)), a = Math.min(1, Math.abs(t) / i), c = Math.max(0, Math.min(1, (l - e) / .14));
			return n + (s ? .088 : .056) * c * r * (1 - a * a);
		}, p = (e) => {
			let t = Math.max(.25, o(e[1])), n = e[2] / t * .42, i = (e[1] - u) / Math.max(.18, l - c) * .34;
			return _t([
				r * .9,
				i,
				n
			]);
		}, m = bt([...a.map((e) => e[1]), ...s ? [
			c,
			.33 + d,
			.4 + d,
			.52 + d,
			.62 + d,
			l
		] : [
			c,
			.35 + d,
			.45 + d,
			.58 + d,
			.72 + d,
			.81 + d,
			l
		]]), h = [
			-1,
			-.82,
			-.62,
			-.38,
			0,
			.38,
			.62,
			.82,
			1
		];
		for (let e = 1; e < m.length; e++) {
			let t = m[e - 1], n = m[e], a = (t + n) * .5 < (s ? .335 : .445) + d;
			for (let e = 1; e < h.length; e++) {
				let s = h[e - 1], c = h[e], l = [
					[
						f(t, o(t) * s),
						t,
						o(t) * s
					],
					[
						f(t, o(t) * c),
						t,
						o(t) * c
					],
					[
						f(n, o(n) * c),
						n,
						o(n) * c
					],
					[
						f(n, o(n) * s),
						n,
						o(n) * s
					]
				];
				i.skin(l, [
					r,
					0,
					0
				], a ? Q : N, a ? "trim" : void 0, l.map(p), "body");
			}
		}
		let g = (e, t, n, a, o, s, c) => {
			i.add(o)([
				[
					0,
					e,
					n(e)
				],
				[
					0,
					e,
					a(e)
				],
				[
					0,
					t,
					a(t)
				],
				[
					0,
					t,
					n(t)
				]
			], [
				r,
				0,
				0
			], s, c);
		};
		if (s) {
			let t = (e) => Z(.36, .5, (e - (.365 + d)) / .275) * x * re;
			g(.37 + d, .635 + d, (e) => -t(e), (e) => t(e), .012, Q, "trim");
			for (let e = 0; e < 5; e++) {
				let n = Z(.405 + d, .595 + d, e / 4), r = t(n) - .03;
				g(n - .006, n + .006, () => -r, () => r, .016, "#2c333b", "alloy");
			}
			g(.36 + d, .378 + d, () => -.37 * x * re, () => .37 * x * re, .018, F, I);
			for (let e of [-1, 1]) g(.372 + d, .615 + d, (n) => e * (t(n) - .022), (n) => e * (t(n) + .014), .019, F, I), g(.365 + d, .59 + d, (n) => e * (t(n) + .014), (n) => e * Math.min(o(n) - .04, t(n) + .135), .013, Q, "trim"), g(.31 + d, .52 + d, () => e * .65 * x, () => e * .68 * x, .012, Q, "trim"), g(.285 + d, .305 + d, () => e * .39 * x, () => e * .68 * x, .016, F, I);
			g(.305 + d, .355 + d, () => -.22, () => .22, .02, "#dfe2e0", "trim"), _ === "police" && (g(.47 + d, .508 + d, () => -.36 * x, () => -.17 * x, .031, "#246be1", "warningBlueA"), g(.47 + d, .508 + d, () => .17 * x, () => .36 * x, .031, "#d82d39", "warningRedB"));
			for (let t of [-1, 1]) {
				g(.575 + d, .695 + d, () => t * .39 * x, () => t * .75 * x, .015, Q, "trim"), g(.578 + d, .608 + d, () => t * .38 * x, () => t * .755 * x, .022, "#fffaf0", "headlamp"), g(.68 + d, .694 + d, () => t * .42 * x, () => t * .74 * x, .02, "#eef5ff", "headlamp"), g(.616 + d, .672 + d, () => t * .44 * x, () => t * .56 * x, .021, "#ffffff", "headlamp"), g(.616 + d, .672 + d, () => t * .59 * x, () => t * .715 * x, .021, "#ffffff", "headlamp");
				let n = [
					2.43,
					2.36,
					2.26,
					2.14,
					2.01,
					1.88
				].map((e) => e * b);
				for (let r = 1; r < n.length; r++) {
					let i = n[r - 1], a = n[r], o = (r - 1) / (n.length - 1), s = r / (n.length - 1), c = Z(.97, .945, o), l = Z(.97, .945, s), u = Z(.72, .925, o), d = Z(.72, .925, s), f = Z(.805, .935, o), p = Z(.805, .935, s), m = (e, n) => [
						e[0] + .004,
						e[1] + .002,
						e[2] + t * n
					];
					e([
						m(H(i, f, t), .013),
						m(H(a, p, t), .013),
						m(H(a, l, t), .013),
						m(H(i, c, t), .013)
					], [
						.35,
						.2,
						t * .9
					], "#192028", "glass", void 0, "body"), e([
						m(H(i, u, t), .016),
						m(H(a, d, t), .016),
						m(H(a, p, t), .016),
						m(H(i, f, t), .016)
					], [
						.35,
						.1,
						t * .92
					], "#fffaf0", "headlamp", void 0, "body");
				}
			}
		} else {
			if (g(.735 + d, .822 + d, () => -.73 * x, () => .73 * x, .014, Q, "trim"), ee) g(.775 + d, .802 + d, () => -.73 * x, () => .73 * x, .02, "#b81d2a", "rearPosition");
			else for (let e of [-1, 1]) g(.775 + d, .808 + d, () => e * .34 * x, () => e * .73 * x, .02, "#b81d2a", "rearPosition");
			for (let t of [-1, 1]) {
				g(.738 + d, .763 + d, () => t * .46 * x, () => t * .55 * x, .022, "#701824", "brakeLamp"), g(.738 + d, .763 + d, () => t * .575 * x, () => t * .69 * x, .022, "#701824", "brakeLamp");
				let n = [
					-2.4,
					-2.35,
					-2.27,
					-2.17,
					-2.07,
					-1.96
				].map((e) => e * b);
				for (let r = 1; r < n.length; r++) {
					let i = n[r - 1], a = n[r], o = (r - 1) / (n.length - 1), s = r / (n.length - 1), c = Z(.92, .9, o), l = Z(.92, .9, s), u = Z(.78, .895, o), d = Z(.78, .895, s), f = Z(.84, .898, o), p = Z(.84, .898, s), m = (e, n) => [
						e[0] - .004,
						e[1] + .002,
						e[2] + t * n
					];
					e([
						m(H(i, u, t), .012),
						m(H(a, d, t), .012),
						m(H(a, p, t), .012),
						m(H(i, f, t), .012)
					], [
						-.35,
						.1,
						t * .92
					], "#1e161a", "glass", void 0, "body"), e([
						m(H(i, f, t), .014),
						m(H(a, p, t), .014),
						m(H(a, l, t), .014),
						m(H(i, c, t), .014)
					], [
						-.35,
						.2,
						t * .9
					], "#b81d2a", "rearPosition", void 0, "body");
				}
			}
			P && g(.828 + d, .852 + d, () => -.66 * x, () => .66 * x, .022, Q, "trim"), g(.56 + d, .665 + d, () => -.23, () => .23, .014, "#1b2026", "trim"), g(.57 + d, .655 + d, () => -.215, () => .215, .018, "#dfe2e0", "trim"), _ === "police" && (g(.675 + d, .821 + d, () => -.44 * x, () => .44 * x, .026, "#1f5b99", "plain"), O(i.add(.033), "POLICE", {
				width: .77 * x,
				height: .108,
				color: "#fffdf3",
				outward: [
					-1,
					0,
					0
				],
				point: (e, t) => [
					0,
					.692 + d + t,
					e
				]
			})), g(.415 + d, .435 + d, () => -.65 * x, () => .65 * x, .018, F, I);
			for (let e of [-1, 1]) g(.388 + d, .412 + d, () => e * .43 * x, () => e * .63 * x, .018, "#8c202a", "plain");
			for (let e of [
				-.42,
				-.21,
				0,
				.21,
				.42
			]) t([
				f(.32 + d, e * x) - .012,
				.325 + d,
				e * x
			], [
				.04,
				.085,
				.018
			], "#252b32", "trim", "body");
			if (ne) for (let e of [-1, 1]) for (let n of [.46, .56]) {
				let r = e * n * x;
				t([
					f(.34 + d, r) - .015,
					.34 + d,
					r
				], [
					.09,
					.052,
					.072
				], Ft, "alloy", "body"), t([
					f(.34 + d, r) - .022,
					.34 + d,
					r
				], [
					.09,
					.036,
					.054
				], Q, "trim", "body");
			}
		}
		i.draw();
	}
	ye(pe, -1), ye(me, 1);
	let be = (e, t) => {
		let [, n, r, i] = B(e);
		return Z(n, r, Math.sqrt(Math.max(0, 1 - Math.min(1, (t / i) ** 2))));
	}, xe = (e, t, n) => {
		let [r, i] = V(e), a = i * (1 - t), o = .032 * (1 - (1 - t) ** 2.2), s = be(e, i);
		return [
			e,
			Math.max(s + .004, r - .032) + o,
			a * n
		];
	}, W = (e, t, n) => {
		let r = H(e, 1, n), i = xe(e, 0, n), a = Math.sin(t * Math.PI) * .026;
		return [
			e,
			Z(r[1], i[1], t),
			Z(r[2], i[2], t) + n * a
		];
	}, Se = (P ? -1.52 : -1.94) * b, Ce = .96 * b, we = P ? -1.14 * b : m, Te = .34 * b, Ee = [
		d,
		Se,
		s,
		-.255 * b,
		c,
		l,
		-.205 * b,
		.68 * b,
		.76 * b,
		u,
		Ce,
		f
	], De = bt([
		...a.map((e) => e[0]),
		...Ee,
		we,
		...Array.from({ length: 18 }, (e, t) => Z(d, f, (t + 1) / 19))
	]), Oe = [
		0,
		.05,
		.24,
		.44,
		.94,
		1
	], ke = [
		0,
		.075,
		.16,
		.3,
		.54,
		.78,
		1
	];
	for (let n of [-1, 1]) {
		for (let t = 1; t < De.length; t++) {
			let r = De[t - 1], i = De[t], a = (r + i) * .5, o = a < Se || a > Ce, s = !y && a > -.255 * b && a < -.205 * b, c = !P && a > -1.04 * b && a < -.94 * b, l = !o && !s && !c ? oe(a, n) : "body";
			for (let t = 1; t < Oe.length; t++) {
				let u = Oe[t - 1], d = Oe[t], f = (u + d) * .5, p = .68 * b, m = !o && a > p && a < Ce && f > .05 && f < .18 + .32 * ((a - p) / (Ce - p)) ** .75, h = t === 1 && !o, g = t === Oe.length - 1 && !o;
				if (de(W, r, i, u, u, d, d, n, o || h || g ? N : s || c || m ? Q : Mt, !o && !s && !c && !h && !g && !m ? "glass" : s || c || m ? "trim" : void 0, l), l !== "body" && (g || h)) {
					let t = W(r, u, n), a = W(i, u, n), o = W(i, d, n), s = W(r, d, n), c = (e) => [
						e[0],
						e[1],
						e[2] - n * .012
					];
					e([
						c(t),
						c(s),
						c(o),
						c(a)
					], [
						0,
						0,
						-n
					], At, "trim", void 0, l);
				}
			}
			for (let e = 1; e < ke.length; e++) {
				let t = ke[e - 1], o = ke[e], s = e === 1, c = a > Te, l = a < we, u = !P && a < m ? "trunk" : "body", d = (c || l) && !s;
				de(xe, r, i, t, t, o, o, n, d ? Mt : N, d ? "glass" : void 0, u);
			}
		}
		for (let [t, r] of [[De[0], -1], [De.at(-1), 1]]) {
			let i = r < 0 && !P ? "trunk" : "body";
			for (let a = 1; a < ke.length; a++) {
				let o = xe(t, ke[a - 1], n), s = xe(t, ke[a], n), c = (e) => [
					t,
					be(t, Math.abs(e[2])) - .004,
					e[2]
				];
				e([
					c(o),
					c(s),
					s,
					o
				], [
					r,
					0,
					0
				], Q, "trim", void 0, i);
			}
			let a = H(t, 1, n), o = xe(t, 0, n);
			e([
				a,
				[
					t,
					be(t, Math.abs(o[2])) - .004,
					o[2]
				],
				o
			], [
				r,
				.3,
				n * .3
			], N, void 0, void 0, i);
		}
		if (!y) {
			let t = [[
				l + .004,
				u - .004,
				n < 0 ? "doorFL" : "doorFR"
			], [
				s + .004,
				c - .004,
				n < 0 ? "doorRL" : "doorRR"
			]];
			for (let [r, i, a] of t) for (let [t, o] of [[r, 1], [i, -1]]) {
				let r = t, i = t + o * .026, s = W(r, .04, n), c = W(i, .04, n), l = W(i, .96, n), u = W(r, .96, n);
				e([
					s,
					c,
					l,
					u
				], [
					0,
					0,
					n
				], Q, "trim", void 0, a);
				let d = (e) => [
					e[0],
					e[1],
					e[2] - n * .012
				];
				e([
					d(s),
					d(u),
					d(l),
					d(c)
				], [
					0,
					0,
					-n
				], Q, "trim", void 0, a);
			}
		}
		let r = n < 0 ? "doorFL" : "doorFR", i = W(.76 * b, .16, n);
		t([
			i[0],
			i[1],
			i[2] + n * .036
		], [
			.095,
			.042,
			.085
		], Q, "trim", r);
		let a = Math.abs(i[2]) + .062, o = i[1] + .025, d = [
			[
				a,
				.072,
				.036
			],
			[
				a + .095,
				.104,
				.048
			],
			[
				a + .18,
				.062,
				.034
			]
		].map(([e, t, r]) => Array.from({ length: 10 }, (a, s) => {
			let c = s * Math.PI / 5;
			return [
				i[0] - .02 + Math.cos(c) * t,
				o + Math.sin(c) * r,
				n * e
			];
		}));
		for (let t = 1; t < d.length; t++) for (let n = 0; n < 10; n++) {
			let a = (n + 1) % 10, s = d[t - 1], c = d[t], l = Math.sin((n + .5) * Math.PI / 5) < -.15;
			e([
				s[n],
				s[a],
				c[a],
				c[n]
			], [
				s[n][0] - (i[0] - .02),
				s[n][1] - o,
				0
			], l ? Q : N, l ? "trim" : void 0, void 0, r);
		}
		if (e(d[0], [
			0,
			0,
			-n
		], Q, "trim", void 0, r), e(d.at(-1), [
			0,
			0,
			n
		], N, void 0, void 0, r), A) {
			let e = V(-.6 * b)[0] + .02, r = n * (V(-.6 * b)[1] - .06);
			t([
				-.68 * b,
				e,
				r
			], [
				1.95 * b,
				.032,
				.036
			], F, I, "body");
		}
	}
	let G = we - (j ? .083 : .06) * b, Ae = P ? "body" : "trunk";
	for (let [t, n, r, i, a] of [[
		.255,
		.039,
		.012,
		Q,
		"trim"
	], [
		.218,
		.021,
		.019,
		"#701824",
		"brakeLamp"
	]]) {
		let o = (e, t) => {
			let n = 1 - Math.abs(t) / V(e)[1], i = xe(e, n, t < 0 ? -1 : 1);
			return [
				i[0] - .007,
				i[1] + r,
				i[2]
			];
		};
		for (let r = 0; r < 8; r++) {
			let s = t * x * (r / 4 - 1), c = t * x * ((r + 1) / 4 - 1), l = G - n * b, u = G + n * b;
			e([
				o(l, s),
				o(l, c),
				o(u, c),
				o(u, s)
			], [
				-1,
				.6,
				0
			], i, a, void 0, Ae);
		}
	}
	if (j && t([
		m + .025 * b,
		a[2][1] + .018,
		0
	], [
		.17 * b,
		.04,
		a[2][1] > 1.55 ? 1.38 * x : 1.32 * x
	], Q, "trim", "trunk"), te) {
		let e = -2.22 * b, n = 1.035 + C;
		t([
			e,
			n,
			0
		], [
			.22,
			.028,
			1.48 * x
		], Q, "trim", "trunk");
		for (let r of [-1, 1]) t([
			e + .02,
			n - .055,
			r * .42 * x
		], [
			.12,
			.1,
			.026
		], Q, "trim", "trunk"), t([
			e,
			n - .008,
			r * .74 * x
		], [
			.25,
			.075,
			.02
		], Q, "trim", "trunk");
	}
	let K = V(-.2 * b)[0];
	_ === "taxi" ? (t([
		-.15 * b,
		K + .085,
		0
	], [
		.24,
		.14,
		.54
	], "#ffe596", "headlamp", "body"), t([
		-.15 * b,
		K + .015,
		0
	], [
		.28,
		.03,
		.58
	], Q, "trim", "body")) : _ === "police" && (O(e, "POLICE", {
		width: 1.15 * x,
		height: .2 * b,
		color: "#174370",
		outward: [
			0,
			1,
			0
		],
		point: (e, t) => {
			let n = 1.97 * b - t, r = -e, i = B(n)[3] - .022, a = Math.acos(Math.min(1, Math.abs(r) / i)) * 2 / Math.PI, o = le(n, a, r < 0 ? -1 : 1);
			return o[1] += .012, o;
		}
	}), t([
		-.18 * b,
		K + .03,
		0
	], [
		.34,
		.05,
		1.08
	], Q, "trim", "body"), t([
		-.18 * b,
		K + .095,
		0
	], [
		.26,
		.085,
		.24
	], "#d4dde4", "alloy", "body"), t([
		-.18 * b,
		K + .095,
		-.34
	], [
		.28,
		.09,
		.36
	], "#246be1", "warningBlueA", "body"), t([
		-.18 * b,
		K + .095,
		.34
	], [
		.28,
		.09,
		.36
	], "#e02a36", "warningRedB", "body"));
}
function Lt(e, t, n, r) {
	let { partSpecs: i } = Ot(e), o = e.paint, s = () => ({
		positions: [],
		normals: [],
		uvs: [],
		colors: [],
		indices: [],
		skipTangentGeneration: !0
	}), c = /* @__PURE__ */ new Map([["body", [
		0,
		0,
		0
	]]]);
	for (let e of i) c.set(e.id, e.pivot);
	let l = /* @__PURE__ */ new Map();
	for (let e of c.keys()) l.set(e, {
		details: s(),
		paint: s(),
		glass: s()
	});
	let u = (e) => e === o ? "paint" : e === Mt || e === Nt ? "glass" : "trim";
	function d(e, t, n, r, i) {
		e.positions.push(t[0], t[1], t[2]), e.normals.push(n[0], n[1], n[2]), e.uvs.push(i, .5), e.colors.push(r[0], r[1], r[2], 1);
	}
	function f(e, t, n) {
		let r = l.get(e) ?? l.get("body");
		return n === "glass" ? {
			mesh: r.glass,
			layer: "details"
		} : t === o ? {
			mesh: r.paint,
			layer: "paint"
		} : {
			mesh: r.details,
			layer: "details"
		};
	}
	return It((e, n, r, i = u(r), o, s = "body") => {
		let [l, p, m] = e, h = p.map((e, t) => e - l[t]), g = m.map((e, t) => e - l[t]), _ = [
			h[1] * g[2] - h[2] * g[1],
			h[2] * g[0] - h[0] * g[2],
			h[0] * g[1] - h[1] * g[0]
		], v = Math.hypot(..._);
		if (v < 1e-7) return;
		let y = _.reduce((e, t, r) => e + t * n[r], 0) < 0, { mesh: b, layer: x } = f(s, r, i), S = c.get(s) ?? [
			0,
			0,
			0
		], C = b.positions.length / 3, w = x === "paint" ? [
			1,
			1,
			1
		] : t(r), T = a(i), E = _.map((e) => e / v * (y ? -1 : 1));
		e.forEach((e, t) => {
			let n = [
				e[0] - S[0],
				e[1] - S[1],
				e[2] - S[2]
			];
			d(b, n, o?.[t] ?? E, w, T);
		});
		for (let t = 1; t < e.length - 1; t++) b.indices.push(C, C + t + +!!y, C + t + +!y);
	}, (e, r, i, o = u(i), s = "body") => {
		let { mesh: l, layer: p } = f(s, i, o), m = c.get(s) ?? [
			0,
			0,
			0
		], h = l.positions.length / 3, g = p === "paint" ? [
			1,
			1,
			1
		] : t(i), _ = a(o);
		for (let t = 0; t < n.positions.length; t += 3) d(l, [
			e[0] + n.positions[t] * r[0] - m[0],
			e[1] + n.positions[t + 1] * r[1] - m[1],
			e[2] + n.positions[t + 2] * r[2] - m[2]
		], n.normals.slice(t, t + 3), g, _);
		for (let e of n.indices) l.indices.push(h + e);
	}, e, r), {
		body: l.get("body"),
		parts: i.map((e) => {
			let t = l.get(e.id);
			return {
				...e,
				details: t.details,
				paint: t.paint,
				glass: t.glass
			};
		})
	};
}
//#endregion
//#region src/vehicles/vehicleWindows.ts
function Rt(e, t, n, r) {
	let i = [];
	for (let a = 0; a < e.length; a++) {
		let o = e[a], s = e[(a + 1) % e.length], c = (o[t] - n) * r, l = (s[t] - n) * r;
		if (c >= 0 && i.push(o), c * l < 0) {
			let e = c / (c - l);
			i.push(o.map((r, i) => i === t ? n : r + (s[i] - r) * e));
		}
	}
	return i;
}
function zt(e) {
	return e.filter((t, n) => {
		let r = e[(n + e.length - 1) % e.length], i = e[(n + 1) % e.length], [a, o, s] = t.map((e, t) => e - r[t]), [c, l, u] = i.map((e, n) => e - t[n]);
		return Math.hypot(o * u - s * l, s * c - a * u, a * l - o * c) > 1e-10;
	});
}
function Bt(e, t, n, r, i, a, o = "plain") {
	let s = t.map((e) => e[i]), c = t.map((e) => e[1]), l = Math.min(...s), u = Math.max(...s), d = Math.min(...c), f = Math.max(...c), p = a.filter((e) => e.left < u && e.right > l && e.bottom < f && e.top > d);
	if (!p.length) {
		e(t, n, r, o);
		return;
	}
	let m = (e, t, n) => [
		e,
		...new Set(n.filter((n) => n > e && n < t).sort((e, t) => e - t)),
		t
	], h = m(d, f, p.flatMap((e) => [e.bottom, e.top]));
	for (let a = 1; a < h.length; a++) {
		let s = h[a - 1], c = h[a], d = (s + c) * .5, f = Rt(Rt(t, 1, s, 1), 1, c, -1), g = p.filter((e) => e.bottom < d && e.top > d), _ = m(l, u, g.flatMap((e) => [e.left, e.right]));
		for (let t = 1; t < _.length; t++) {
			let a = _[t - 1], s = _[t], c = (a + s) * .5, l = g.find((e) => e.left < c && e.right > c), u = zt(Rt(Rt(f, i, a, 1), i, s, -1));
			u.length >= 3 && e(u, n, l?.color ?? r, l ? l.finish ?? "glass" : o);
		}
	}
}
//#endregion
//#region src/vehicles/cityVehicleModel.ts
var Vt = {
	sedan: "#889198",
	coupe: "#b5282c",
	luxury: "#1f2a38",
	wagon: "#5e6b73",
	hatchback: "#a54c3e",
	suv: "#4c6d61",
	taxi: "#eeaf37",
	police: "#f4f4ed",
	bus: "#247f7e",
	tractor: "#b44337",
	trailer: "#e3e1d9",
	bayBoat: "#205d78",
	touristShip: "#1e4f73",
	cargoShip: "#243d54",
	islandPlane: "#347880",
	airliner: "#1e4f82"
};
function Ht(e) {
	switch (e) {
		case "sedan": return {
			family: "sedan",
			livery: "civil"
		};
		case "coupe": return {
			family: "coupe",
			livery: "civil"
		};
		case "luxury": return {
			family: "luxury",
			livery: "civil"
		};
		case "wagon": return {
			family: "wagon",
			livery: "civil"
		};
		case "hatchback": return {
			family: "hatchback",
			livery: "civil"
		};
		case "suv": return {
			family: "suv",
			livery: "civil"
		};
		case "taxi": return {
			family: "sedan",
			livery: "taxi"
		};
		case "police": return {
			family: "wagon",
			livery: "police"
		};
		default: return null;
	}
}
var Ut = (e) => e <= .04045 ? e / 12.92 : ((e + .055) / 1.055) ** 2.4, $ = (e) => [
	Ut(parseInt(e.slice(1, 3), 16) / 255),
	Ut(parseInt(e.slice(3, 5), 16) / 255),
	Ut(parseInt(e.slice(5, 7), 16) / 255)
];
function Wt() {
	let e = [
		[
			-.5,
			-.5,
			-.5
		],
		[
			.5,
			-.5,
			-.5
		],
		[
			.5,
			.5,
			-.5
		],
		[
			-.5,
			.5,
			-.5
		],
		[
			-.5,
			-.5,
			.5
		],
		[
			.5,
			-.5,
			.5
		],
		[
			.5,
			.5,
			.5
		],
		[
			-.5,
			.5,
			.5
		]
	], t = [
		[
			0,
			3,
			2,
			1
		],
		[
			4,
			5,
			6,
			7
		],
		[
			0,
			4,
			7,
			3
		],
		[
			1,
			2,
			6,
			5
		],
		[
			0,
			1,
			5,
			4
		],
		[
			3,
			7,
			6,
			2
		]
	], n = [], r = [], i = [];
	for (let a of t) {
		let t = e[a[0]], o = e[a[1]], s = e[a[2]], c = o.map((e, n) => e - t[n]), l = s.map((e, n) => e - t[n]), u = [
			c[1] * l[2] - c[2] * l[1],
			c[2] * l[0] - c[0] * l[2],
			c[0] * l[1] - c[1] * l[0]
		], d = n.length / 3;
		for (let t of a) n.push(...e[t]), r.push(...u);
		i.push(d, d + 1, d + 2, d, d + 2, d + 3);
	}
	return {
		positions: n,
		normals: r,
		indices: i
	};
}
function Gt(e, t = "all", n = 1) {
	let r = {
		positions: [],
		normals: [],
		uvs: [],
		colors: [],
		indices: [],
		skipTangentGeneration: !0
	}, i = Wt(), o = $e(e), s = o ? et(e, n) : void 0, c = o ? s.paint : e === "van" ? ce(e, n) : Vt[e], l = "#314a56", u = "#262e32", d = (e) => t === "all" || t === "paint" == (e === c), f = (e) => e === c ? "paint" : e === l ? "glass" : "trim";
	function p(e, t, n, i) {
		r.positions.push(...e), r.normals.push(...t), r.uvs.push(i, .5), r.colors.push(...n, 1);
	}
	function m(e, n, i, o = f(i), s) {
		if (!d(i)) return;
		let [c, l, u] = e, m = l.map((e, t) => e - c[t]), h = u.map((e, t) => e - c[t]), g = [
			m[1] * h[2] - m[2] * h[1],
			m[2] * h[0] - m[0] * h[2],
			m[0] * h[1] - m[1] * h[0]
		], _ = Math.hypot(...g);
		if (_ < 1e-7) return;
		let v = g.reduce((e, t, r) => e + t * n[r], 0) < 0, y = r.positions.length / 3, b = t === "paint" ? [
			1,
			1,
			1
		] : $(i), x = a(o), S = g.map((e) => e / _ * (v ? -1 : 1));
		e.forEach((e, t) => p(e, s?.[t] ?? S, b, x));
		for (let t = 1; t < e.length - 1; t++) r.indices.push(y, y + t + +!!v, y + t + +!v);
	}
	function h(e, n, o, s = f(o)) {
		if (!d(o)) return;
		let c = r.positions.length / 3, l = t === "paint" ? [
			1,
			1,
			1
		] : $(o), u = a(s);
		for (let t = 0; t < i.positions.length; t += 3) p([
			0,
			1,
			2
		].map((r) => e[r] + i.positions[t + r] * n[r]), i.normals.slice(t, t + 3), l, u);
		for (let e of i.indices) r.indices.push(c + e);
	}
	function g({ x: e, bottom: t, top: n, half: r, bevel: i }) {
		let a = Math.min(i, (n - t) * .37);
		return [
			[
				e,
				t,
				-r + a
			],
			[
				e,
				t + a,
				-r
			],
			[
				e,
				n - a,
				-r
			],
			[
				e,
				n,
				-r + a
			],
			[
				e,
				n,
				r - a
			],
			[
				e,
				n - a,
				r
			],
			[
				e,
				t + a,
				r
			],
			[
				e,
				t,
				r - a
			]
		];
	}
	function _(e, t, n = f(t), r = [], i = !1, a) {
		let o = e.map(g), s = [
			[
				0,
				-1,
				-1
			],
			[
				0,
				0,
				-1
			],
			[
				0,
				1,
				-1
			],
			[
				0,
				1,
				0
			],
			[
				0,
				1,
				1
			],
			[
				0,
				0,
				1
			],
			[
				0,
				-1,
				1
			],
			[
				0,
				-1,
				0
			]
		];
		a?.(o[0], [
			-1,
			0,
			0
		], -1, 0) || m(o[0], [
			-1,
			0,
			0
		], t, n), a?.(o.at(-1), [
			1,
			0,
			0
		], -1, o.length - 1) || m(o.at(-1), [
			1,
			0,
			0
		], t, n);
		for (let e = 1; e < o.length; e++) for (let c = 0; c < 8; c++) {
			let l = (c + 1) % 8, u = [
				o[e - 1][c],
				o[e][c],
				o[e][l],
				o[e - 1][l]
			];
			if (!a?.(u, s[c], c, e)) {
				if (r.length && (c === 1 || c === 5)) v(u, s[c], t, r);
				else if (i) {
					let r = (e) => {
						let t = o[Math.max(0, e - 1)], n = o[Math.min(o.length - 1, e + 1)], r = n[c].map((e, r) => (e + n[l][r] - t[c][r] - t[l][r]) * .5), i = o[e][l].map((t, n) => t - o[e][c][n]), a = [
							r[1] * i[2] - r[2] * i[1],
							r[2] * i[0] - r[0] * i[2],
							r[0] * i[1] - r[1] * i[0]
						], s = Math.hypot(...a) || 1;
						return a.map((e) => -e / s);
					}, i = r(e - 1), a = r(e);
					m(u, s[c], t, n, [
						i,
						a,
						a,
						i
					]);
				} else m(u, s[c], t, n);
			}
		}
	}
	function v(e, t, n, r) {
		let [i, a, o, s] = e, c = i[0], l = a[0], u = r.filter((e) => e.from < l && e.to > c);
		if (!u.length) {
			m(e, t, n, "paint");
			return;
		}
		let d = [
			c,
			l,
			...u.flatMap((e) => [e.from, e.to]).filter((e) => e > c && e < l)
		], f = [...new Set(d)].sort((e, t) => e - t), p = (e, t) => {
			let n = (e - c) / (l - c), r = i[1] + (s[1] - i[1]) * t;
			return [
				e,
				r + (a[1] + (o[1] - a[1]) * t - r) * n,
				i[2] + (a[2] - i[2]) * n
			];
		}, h = (e, t) => {
			let n = (t - c) / (l - c), r = i[1] + (a[1] - i[1]) * n, u = s[1] + (o[1] - s[1]) * n;
			return Math.max(0, Math.min(1, (e - r) / (u - r)));
		};
		for (let e = 1; e < f.length; e++) {
			let r = f[e - 1], i = f[e], a = (r + i) * .5, o = u.filter((e) => e.from < a && e.to > a).reverse(), s = [
				-Infinity,
				...new Set(o.flatMap((e) => [e.bottom, e.top]).sort((e, t) => e - t)),
				Infinity
			];
			t[2] > 0 && s.reverse();
			for (let e = 1; e < s.length; e++) {
				let a = s[e - 1], c = s[e], l = (a + c) * .5, u = o.find((e) => l >= e.bottom && l <= e.top)?.color ?? n;
				m([
					p(r, h(a, r)),
					p(i, h(a, i)),
					p(i, h(c, i)),
					p(r, h(c, r))
				], t, u, "paint");
			}
		}
	}
	function y(e, t, n, r, i = 16) {
		let a = [
			[r, n - .175],
			[r, n + .04],
			[r * .92, n + .085],
			[r * .54, n + .085],
			[r * .54, n + .112],
			[r * .17, n + .112]
		].map(([n, a]) => Array.from({ length: i }, (o, s) => {
			let c = s * 2 * Math.PI / i;
			return [
				e + Math.cos(c) * n,
				r + Math.sin(c) * n,
				a * t
			];
		}));
		for (let n = 1; n < a.length; n++) {
			let o = a[n - 1], s = a[n], c = n <= 3 ? "#292b2d" : "#a6adb0";
			for (let a = 0; a < i; a++) {
				let i = (a + 1) % o.length, l = n === 3 || n === 5 ? [
					0,
					0,
					t
				] : [
					o[a][0] + o[i][0] - 2 * e,
					o[a][1] + o[i][1] - 2 * r,
					0
				];
				m([
					o[a],
					o[i],
					s[i],
					s[a]
				], l, c, n <= 3 ? "rubber" : "alloy");
			}
		}
		m(a.at(-1), [
			0,
			0,
			t
		], "#666e73", "alloy");
	}
	let b = Ht(e);
	if (b) return It(m, h, Dt(b.family, n, b.livery, c)), r;
	if (s) return s.emit(m, h, c), r;
	if (e === "van") return ue(m, h, c), r;
	if (e === "tractor") {
		h([
			-.15,
			.78,
			0
		], [
			6.35,
			.34,
			1.52
		], u), h([
			-2.1,
			1.12,
			0
		], [
			.9,
			.18,
			1.44
		], "#47494b"), _([
			{
				x: -.08,
				bottom: 1.01,
				top: 3.52,
				half: 1.21,
				bevel: .12
			},
			{
				x: 1.73,
				bottom: .94,
				top: 3.54,
				half: 1.22,
				bevel: .12
			},
			{
				x: 2.9,
				bottom: .76,
				top: 3.28,
				half: 1.17,
				bevel: .15
			},
			{
				x: 3.24,
				bottom: .68,
				top: 2.53,
				half: 1.03,
				bevel: .17
			}
		], c, "paint", [], !1, (e, t, n, r) => n === 1 || n === 5 ? (Bt(m, e, t, c, 0, [{
			left: .99,
			right: 2.55,
			bottom: 2.33,
			top: 3.1,
			color: l
		}, {
			left: .955,
			right: 2.585,
			bottom: 2.3,
			top: 3.135,
			color: u,
			finish: "trim"
		}], "paint"), !0) : n === 3 && r === 3 && (Bt(m, e, t, c, 2, [{
			left: -.845,
			right: .845,
			bottom: 2.63,
			top: 3.185,
			color: l
		}, {
			left: -.88,
			right: .88,
			bottom: 2.596,
			top: 3.219,
			color: u,
			finish: "trim"
		}], "paint"), !0)), h([
			3.243,
			1.56,
			0
		], [
			.052,
			1.11,
			1.4
		], u), h([
			3.262,
			.76,
			0
		], [
			.069,
			.24,
			2.17
		], "#515a60");
		for (let e = 0; e < 5; e++) h([
			3.278,
			1.22 + e * .15,
			0
		], [
			.048,
			.042,
			1.36
		], "#697379", "alloy");
		for (let e of [-1, 1]) {
			for (let t of [-2.9, 2.02]) y(t, e, 1.13, .5, 12);
			h([
				.05,
				.85,
				e * .81
			], [
				1.52,
				.51,
				.74
			], "#747d82"), h([
				1.08,
				.83,
				e * 1.125
			], [
				.63,
				.16,
				.28
			], u), h([
				1.25,
				2.1,
				e * 1.232
			], [
				.23,
				.056,
				.038
			], u), h([
				2.54,
				2.28,
				e * 1.32
			], [
				.13,
				.1,
				.34
			], u), h([
				2.61,
				2.41,
				e * 1.51
			], [
				.23,
				.44,
				.16
			], u), h([
				3.2515,
				1.02,
				e * .865
			], [
				.105,
				.22,
				.37
			], "#fff2d1", "headlamp"), h([
				-3.325,
				.89,
				e * .79
			], [
				.071,
				.19,
				.33
			], "#b92a31", "tailLamp");
		}
		return r;
	}
	if (e === "trailer") {
		_([{
			x: -5.55,
			bottom: 1.189,
			top: 3.979,
			half: 1.265,
			bevel: .018
		}, {
			x: 5.55,
			bottom: 1.189,
			top: 3.979,
			half: 1.265,
			bevel: .018
		}], c, "paint", [{
			from: -5.54,
			to: 5.54,
			bottom: 1.277,
			top: 1.353,
			color: "#eac853"
		}]), h([
			0,
			1.145,
			0
		], [
			11.18,
			.195,
			2.44
		], "#70777b", "alloy"), h([
			-2.12,
			.81,
			0
		], [
			6.68,
			.42,
			1.62
		], u), h([
			2.44,
			.43,
			0
		], [
			.33,
			.88,
			1.46
		], "#3e484b"), h([
			-5.576,
			2.58,
			0
		], [
			.07,
			2.7,
			.045
		], "#8d9596"), h([
			-5.68,
			.61,
			0
		], [
			.13,
			.14,
			2.44
		], "#a2a7a7");
		for (let e of [-1, 1]) {
			for (let t of [
				-3.97,
				-2.76,
				-1.55
			]) y(t, e, 1.13, .47, 12);
			h([
				.35,
				.8,
				e * 1.15
			], [
				3.08,
				.22,
				.1
			], "#949a9d"), h([
				-5.567,
				2.6,
				e * 1.198
			], [
				.08,
				2.65,
				.085
			], "#a4a7a7", "alloy"), h([
				-5.575,
				2.56,
				e * .59
			], [
				.088,
				2.43,
				.056
			], "#8d9596", "alloy"), h([
				-5.676,
				.87,
				e * .972
			], [
				.071,
				.17,
				.41
			], "#c03838", "tailLamp");
			for (let t of [
				-4.75,
				-.53,
				3.75
			]) h([
				t,
				1.13,
				e * 1.228
			], [
				.14,
				.086,
				.071
			], "#edb253");
			h([
				-5.587,
				1.315,
				e * .905
			], [
				.104,
				.094,
				.45
			], "#b63034", "tailLamp");
		}
		return r;
	}
	if (e === "bus") {
		let e = "#e4e3d4", t = (e) => Array.from({ length: 6 }, (t, n) => {
			let r = -4.04 + n * 1.53;
			return e && (n === 1 || n === 5) ? [-.34, .34].map((e) => ({
				left: r + e - .27,
				right: r + e + .27,
				bottom: 1.04,
				top: 2.66,
				color: "#567480"
			})) : [{
				left: r - .685,
				right: r + .685,
				bottom: 1.645,
				top: 2.705,
				color: l
			}];
		}).flat(), n = [t(!1), t(!0)];
		for (let e of n) e.push({
			left: -4.845,
			right: 4.685,
			bottom: 1.19,
			top: 1.57,
			color: c,
			finish: "paint"
		});
		let i = [
			{
				left: -.96,
				right: .96,
				bottom: 1.54,
				top: 2.66,
				color: l
			},
			...Array.from({ length: 9 }, (e, t) => ({
				left: -.64 + t * .15,
				right: -.56 + t * .15,
				bottom: 2.75,
				top: 2.81,
				color: "#e9b64b",
				finish: "trim"
			})),
			{
				left: -.82,
				right: .82,
				bottom: 2.7,
				top: 2.86,
				color: u,
				finish: "trim"
			}
		];
		_([
			{
				x: -5.25,
				bottom: .47,
				top: 2.91,
				half: 1.12,
				bevel: .13
			},
			{
				x: -4.91,
				bottom: .43,
				top: 3.06,
				half: 1.22,
				bevel: .09
			},
			{
				x: 4.9,
				bottom: .43,
				top: 3.06,
				half: 1.22,
				bevel: .09
			},
			{
				x: 5.25,
				bottom: .47,
				top: 2.91,
				half: 1.11,
				bevel: .13
			}
		], e, "paint", [], !1, (t, r, a, o) => a === 1 || a === 5 ? (Bt(m, t, r, e, 0, n[a === 1 ? 0 : 1], "paint"), !0) : a === -1 && (Bt(m, t, r, e, 2, o === 0 ? [{
			left: -.92,
			right: .92,
			bottom: 1.72,
			top: 2.59,
			color: "#435e66"
		}] : i, "paint"), !0)), h([
			0,
			3.145,
			0
		], [
			3.47,
			.24,
			1.58
		], "#6a8386");
		for (let e of [-1, 1]) {
			for (let t of [-3.12, 3.12]) y(t, e, 1.17, .45);
			h([
				5.265,
				.89,
				e * .88
			], [
				.07,
				.23,
				.43
			], "#fff2d1", "headlamp"), h([
				-5.265,
				.94,
				e * .91
			], [
				.07,
				.29,
				.22
			], "#bf2c31", "tailLamp"), h([
				4.65,
				2.01,
				e * 1.36
			], [
				.15,
				.094,
				.25
			], u), h([
				4.75,
				2.075,
				e * 1.48
			], [
				.22,
				.28,
				.13
			], "#424c51");
		}
		return h([
			5.272,
			.68,
			0
		], [
			.076,
			.13,
			1.88
		], "#53676b"), h([
			-5.281,
			.658,
			0
		], [
			.096,
			.13,
			1.88
		], "#53676b"), r;
	}
	let x = e === "police", S = e === "wagon" || x, C = S ? .935 : .895, w = S ? 2.36 : 2.275, T = -w, E = x ? [{
		from: -1.22,
		to: .98,
		bottom: .585,
		top: .775,
		color: "#2463a0"
	}, {
		from: -.62,
		to: -.32,
		bottom: .6325,
		top: .7315,
		color: "#dfedf5"
	}] : e === "taxi" ? [{
		from: -.875,
		to: .395,
		bottom: .585,
		top: .685,
		color: "#454139"
	}] : [];
	_([
		{
			x: T,
			bottom: .33,
			top: .795,
			half: C - .2,
			bevel: .1
		},
		{
			x: T + .34,
			bottom: .265,
			top: .94,
			half: C,
			bevel: .09
		},
		{
			x: -1,
			bottom: .265,
			top: .985,
			half: C,
			bevel: .08
		},
		{
			x: .8,
			bottom: .25,
			top: .91,
			half: C,
			bevel: .08
		},
		{
			x: w - .34,
			bottom: .27,
			top: .82,
			half: C - .045,
			bevel: .09
		},
		{
			x: w,
			bottom: .32,
			top: .712,
			half: C - .22,
			bevel: .09
		}
	], c, "paint", E, !0);
	let D = S ? -1.86 : -1.48, O = S ? -1.68 : -.92, k = S ? 1.54 : 1.42, ee = {
		x: D,
		bottom: .915,
		top: .988,
		half: C - .08,
		bevel: .025
	}, A = {
		x: O,
		bottom: .89,
		top: k,
		half: C - .19,
		bevel: .055
	}, j = {
		x: .4,
		bottom: .87,
		top: k,
		half: C - .2,
		bevel: .052
	};
	_([
		ee,
		A,
		j,
		{
			x: 1.12,
			bottom: .84,
			top: .925,
			half: C - .085,
			bevel: .027
		}
	], l), _([{
		...A,
		bottom: k - .048,
		top: k + .055
	}, {
		...j,
		bottom: k - .048,
		top: k + .055
	}], c);
	for (let e of [-1, 1]) {
		for (let t of [-1.37, 1.37]) y(t, e, C - .015, .325);
		h([
			-.2,
			1.12,
			e * (C - .174)
		], [
			.063,
			.39,
			.027
		], u), h([
			.9,
			1.062,
			e * (C - .074)
		], [
			.155,
			.115,
			.21
		], c), h([
			-.56,
			.81,
			e * (C + .003)
		], [
			.24,
			.039,
			.05
		], u), h([
			w + .013,
			.603,
			e * (C - .36)
		], [
			.068,
			.137,
			.29
		], "#fff0ce", "headlamp"), h([
			T - .014,
			.66,
			e * (C - .32)
		], [
			.068,
			.134,
			.285
		], "#c03838", "tailLamp");
	}
	if (h([
		w + .008,
		.47,
		0
	], [
		.05,
		.155,
		.45
	], u), h([
		T - .021,
		.505,
		0
	], [
		.082,
		.095,
		.42
	], "#e5e5d3"), e === "taxi" && (h([
		-.35,
		k + .158,
		0
	], [
		.48,
		.18,
		.26
	], "#ffe5a1"), h([
		-.11,
		k + .165,
		0
	], [
		.053,
		.078,
		.19
	], "#393a34")), x) {
		h([
			-.36,
			k + .1,
			0
		], [
			.46,
			.115,
			1.02
		], "#303a44"), h([
			-.37,
			k + .194,
			0
		], [
			.37,
			.108,
			.26
		], "#acbbca");
		for (let e of [-1, 1]) h([
			-.371,
			k + .208,
			e * .304
		], [
			.409,
			.126,
			.322
		], "#246be1");
	}
	return r;
}
function Kt(e, t = 1, n) {
	let r = Ht(e);
	if (r) {
		let e = Dt(r.family, t, r.livery);
		return {
			model: Lt(e, $, Wt(), n),
			defaultPaint: e.paint
		};
	}
	if ($e(e)) {
		let { emit: r, paint: i, parts: a } = et(e, t);
		return l(i, a, r, $, Wt(), n);
	}
	return e === "bus" || e === "tractor" || e === "trailer" || e === "van" ? de(e, t, $, Wt(), n) : e === "bayBoat" || e === "touristShip" || e === "cargoShip" ? ke(e, t, $, Wt()) : e === "islandPlane" ? gt(t, $, Wt()) : e === "airliner" ? pt(t, $, Wt()) : null;
}
//#endregion
//#region src/vehicles/types.ts
var qt = [
	{
		kind: "sedan",
		brand: "Aurelia",
		modelCode: "S4",
		category: "Passenger",
		label: "Aurelia S4 · Sedan",
		paintable: !0,
		defaultPaint: "#889198",
		inspectDistance: 7.4,
		inspectHeight: .85,
		fleetOffset: [-9, -4.2],
		headlamps: {
			x: 2.48,
			y: .65,
			z: .58,
			rearX: -2.42,
			range: 34,
			intensity: 46
		}
	},
	{
		kind: "coupe",
		brand: "Korvus",
		modelCode: "GT-R1",
		category: "Passenger",
		label: "Korvus GT-R1 · Coupe",
		paintable: !0,
		defaultPaint: "#b5282c",
		inspectDistance: 7.2,
		inspectHeight: .8,
		fleetOffset: [-6, -4.2],
		headlamps: {
			x: 2.38,
			y: .6,
			z: .62,
			rearX: -2.36,
			range: 36,
			intensity: 50
		}
	},
	{
		kind: "luxury",
		brand: "Aurelia",
		modelCode: "S8 Sovereign",
		category: "Passenger",
		label: "Aurelia S8 · Luxury",
		paintable: !0,
		defaultPaint: "#1f2a38",
		inspectDistance: 8.1,
		inspectHeight: .88,
		fleetOffset: [-4.5, -4.2],
		headlamps: {
			x: 2.7,
			y: .67,
			z: .62,
			rearX: -2.62,
			range: 38,
			intensity: 52
		}
	},
	{
		kind: "wagon",
		brand: "Aurelia",
		modelCode: "T5 Touring",
		category: "Passenger",
		label: "Aurelia T5 · Wagon",
		paintable: !0,
		defaultPaint: "#5e6b73",
		inspectDistance: 7.6,
		inspectHeight: .9,
		fleetOffset: [-3, -4.2],
		headlamps: {
			x: 2.5,
			y: .66,
			z: .59,
			rearX: -2.46,
			range: 34,
			intensity: 46
		}
	},
	{
		kind: "hatchback",
		brand: "Korvus",
		modelCode: "K3 Pulse",
		category: "Passenger",
		label: "Korvus K3 · Hatch",
		paintable: !0,
		defaultPaint: "#a54c3e",
		inspectDistance: 6.9,
		inspectHeight: .88,
		fleetOffset: [0, -4.2],
		headlamps: {
			x: 2.18,
			y: .65,
			z: .56,
			rearX: -2.14,
			range: 32,
			intensity: 44
		}
	},
	{
		kind: "suv",
		brand: "Terran",
		modelCode: "X7 Atlas",
		category: "Passenger",
		label: "Terran X7 · SUV",
		paintable: !0,
		defaultPaint: "#4c6d61",
		inspectDistance: 7.9,
		inspectHeight: 1.02,
		fleetOffset: [3, -4.2],
		headlamps: {
			x: 2.48,
			y: .82,
			z: .64,
			rearX: -2.44,
			range: 38,
			intensity: 52
		}
	},
	{
		kind: "taxi",
		brand: "Aurelia",
		modelCode: "S4 Metro",
		category: "Passenger",
		label: "Aurelia S4 · Taxi",
		paintable: !1,
		defaultPaint: "#eeaf37",
		inspectDistance: 7.4,
		inspectHeight: .9,
		fleetOffset: [6, -4.2],
		headlamps: {
			x: 2.48,
			y: .65,
			z: .58,
			rearX: -2.42,
			range: 34,
			intensity: 46
		}
	},
	{
		kind: "police",
		brand: "Terran",
		modelCode: "T5 Interceptor",
		category: "Passenger",
		label: "Terran T5 · Police",
		emergencyLights: !0,
		paintable: !1,
		defaultPaint: "#f4f4ed",
		inspectDistance: 7.6,
		inspectHeight: .95,
		fleetOffset: [9, -4.2],
		headlamps: {
			x: 2.5,
			y: .66,
			z: .59,
			rearX: -2.46,
			range: 38,
			intensity: 54
		}
	},
	{
		kind: "bus",
		brand: "Metroliner",
		modelCode: "E12 City",
		category: "Commercial",
		label: "Metroliner E12 · Bus",
		paintable: !0,
		defaultPaint: "#278684",
		inspectDistance: 18,
		inspectHeight: 1.65,
		fleetOffset: [-7, 3.6],
		headlamps: {
			x: 5.95,
			y: .82,
			z: .95,
			rearX: -5.9,
			range: 44,
			intensity: 58
		}
	},
	{
		kind: "tractor",
		brand: "Titan",
		modelCode: "FH-540",
		category: "Commercial",
		label: "Titan FH-540 · Tractor",
		paintable: !0,
		defaultPaint: "#b44337",
		inspectDistance: 10.5,
		inspectHeight: 1.85,
		fleetOffset: [2.2, 3.6],
		headlamps: {
			x: 3.18,
			y: .96,
			z: .94,
			rearX: -3.15,
			range: 46,
			intensity: 60
		}
	},
	{
		kind: "trailer",
		brand: "Titan",
		modelCode: "Cargo 13.6",
		category: "Commercial",
		label: "Titan 13.6 · Trailer",
		paintable: !0,
		defaultPaint: "#e3e1d9",
		inspectDistance: 16.5,
		inspectHeight: 2.1,
		fleetOffset: [12.5, 3.6]
	},
	{
		kind: "van",
		brand: "Terran",
		modelCode: "V5",
		category: "Commercial",
		label: "Terran V5 · Cargo Van",
		paintable: !0,
		defaultPaint: "#dde3e5",
		inspectDistance: 8.8,
		inspectHeight: 1.08,
		fleetOffset: [-2.4, 6.7],
		headlamps: {
			x: 2.47,
			y: .96,
			z: .735,
			rearX: -2.61,
			range: 37,
			intensity: 48
		}
	},
	{
		kind: "bayBoat",
		brand: "Adriatik",
		modelCode: "280 Bay",
		category: "Maritime",
		label: "Adriatik 280 · Boat",
		paintable: !0,
		defaultPaint: "#205d78",
		inspectDistance: 14.5,
		inspectHeight: 1.5,
		fleetOffset: [0, 0],
		headlamps: {
			x: 3.8,
			y: 1.85,
			z: 0,
			range: 45,
			intensity: 52
		}
	},
	{
		kind: "touristShip",
		brand: "Adriatik",
		modelCode: "Panorama 65",
		category: "Maritime",
		label: "Adriatik 65 · Ship",
		paintable: !0,
		defaultPaint: "#1e4f73",
		inspectDistance: 35,
		inspectHeight: 3.8,
		fleetOffset: [0, 0],
		headlamps: {
			x: 11.2,
			y: 5.2,
			z: 0,
			range: 65,
			intensity: 68
		}
	},
	{
		kind: "cargoShip",
		brand: "Nordmare",
		modelCode: "C-380",
		category: "Maritime",
		label: "Nordmare C-380 · Cargo",
		paintable: !0,
		defaultPaint: "#243d54",
		inspectDistance: 56,
		inspectHeight: 5.5,
		fleetOffset: [0, 0],
		headlamps: {
			x: 18,
			y: 5.2,
			z: 0,
			range: 80,
			intensity: 75
		}
	},
	{
		kind: "islandPlane",
		brand: "Albatros",
		modelCode: "Twin-19",
		category: "Aviation",
		label: "Albatros Twin-19",
		paintable: !0,
		defaultPaint: "#347880",
		inspectDistance: 25,
		inspectHeight: 2.1,
		fleetOffset: [0, 0],
		headlamps: {
			x: 3.4,
			y: .72,
			z: 0,
			range: 55,
			intensity: 60
		}
	},
	{
		kind: "airliner",
		brand: "AeroNova",
		modelCode: "N-180",
		category: "Aviation",
		label: "AeroNova N-180 · Jet",
		paintable: !0,
		defaultPaint: "#1e4f82",
		inspectDistance: 54,
		inspectHeight: 4,
		fleetOffset: [0, 0],
		headlamps: {
			x: 12.5,
			y: 1.45,
			z: 0,
			range: 85,
			intensity: 80
		}
	},
	{
		kind: "ambulance",
		brand: "Terran",
		modelCode: "V5 EMS",
		category: "Commercial",
		label: "Terran V5 EMS · Ambulance",
		emergencyLights: !0,
		paintable: !0,
		defaultPaint: "#e8ece8",
		inspectDistance: 9,
		inspectHeight: 1.15,
		fleetOffset: [-7, 7],
		headlamps: {
			x: 2.47,
			y: .96,
			z: .735,
			rearX: -2.61,
			range: 37,
			intensity: 48
		}
	},
	{
		kind: "scooter",
		brand: "Korvus",
		modelCode: "C125",
		category: "Passenger",
		label: "Korvus C125 · City Scooter",
		paintable: !0,
		defaultPaint: "#4c8b87",
		inspectDistance: 3.8,
		inspectHeight: .57,
		fleetOffset: [-12.2, -4.2],
		headlamps: {
			x: .68,
			y: 1.01,
			z: 0,
			rearX: -1.02,
			range: 21,
			intensity: 19
		}
	},
	{
		kind: "boxTruck",
		brand: "Titan",
		modelCode: "D7",
		category: "Commercial",
		label: "Titan D7 · Box Truck",
		paintable: !0,
		defaultPaint: "#33776a",
		inspectDistance: 12.6,
		inspectHeight: 1.63,
		fleetOffset: [5, 7],
		headlamps: {
			x: 3.29,
			y: 1.29,
			z: .85,
			rearX: -3.48,
			range: 42,
			intensity: 56
		}
	},
	{
		kind: "carFerry",
		brand: "Adriatik",
		modelCode: "R24",
		category: "Maritime",
		label: "Adriatik R24 · Car Ferry",
		paintable: !0,
		defaultPaint: "#22546c",
		inspectDistance: 36,
		inspectHeight: 3.05,
		fleetOffset: [0, 0]
	},
	{
		kind: "helicopter",
		brand: "Albatros",
		modelCode: "H9",
		category: "Aviation",
		label: "Albatros H9 · Rescue Helicopter",
		paintable: !0,
		defaultPaint: "#bd482f",
		inspectDistance: 15.9,
		inspectHeight: 1.55,
		fleetOffset: [0, 0],
		headlamps: {
			x: 1.95,
			y: .96,
			z: 0,
			range: 45,
			intensity: 43
		}
	},
	{
		kind: "fireEngine",
		brand: "Titan",
		modelCode: "F7",
		category: "Commercial",
		label: "Titan F7 · Fire Engine",
		emergencyLights: !0,
		paintable: !0,
		defaultPaint: "#bc2529",
		inspectDistance: 12.6,
		inspectHeight: 1.63,
		fleetOffset: [12.4, 7],
		headlamps: {
			x: 3.29,
			y: 1.29,
			z: .85,
			rearX: -3.48,
			range: 42,
			intensity: 56
		}
	}
], Jt = [
	{
		id: "default",
		label: "Default",
		hex: ""
	},
	{
		id: "slate",
		label: "Steel Blue",
		hex: "#445f74"
	},
	{
		id: "crimson",
		label: "Crimson Red",
		hex: "#a54c3e"
	},
	{
		id: "pearl",
		label: "Pearl White",
		hex: "#e0ded5"
	},
	{
		id: "graphite",
		label: "Graphite",
		hex: "#293035"
	},
	{
		id: "forest",
		label: "Forest Green",
		hex: "#4c6d61"
	},
	{
		id: "silver",
		label: "Silver",
		hex: "#aaaead"
	},
	{
		id: "ochre",
		label: "Warm Ochre",
		hex: "#c69957"
	}
], Yt = "1.2.1";
function Xt(e) {
	return e ? qt.filter((t) => !(e.category && t.category !== e.category || e.brand && t.brand.toLowerCase() !== e.brand.toLowerCase() || e.kind && t.kind !== e.kind)) : qt;
}
function Zt(e) {
	return qt.find((t) => t.kind === e) ?? qt[0];
}
function Qt(e) {
	if (!e || e.positions.length === 0) return null;
	let t = new Float32Array(e.positions), n = new Float32Array(e.normals), r = new Float32Array(e.uvs), i = new Float32Array(e.colors), a = new Uint32Array(e.indices);
	return {
		positions: t,
		normals: n,
		uvs: r,
		colors: i,
		indices: a,
		vertexCount: t.length / 3,
		triangleCount: a.length / 3,
		skipTangentGeneration: !0
	};
}
function $t(e, t) {
	let n = {
		positions: e ? e.positions.slice() : [],
		normals: e ? e.normals.slice() : [],
		uvs: e ? e.uvs.slice() : [],
		colors: e ? e.colors.slice() : [],
		indices: e ? e.indices.slice() : [],
		skipTangentGeneration: !0
	};
	for (let { mesh: e, pivot: r } of t) {
		if (!e || e.positions.length === 0) continue;
		let t = n.positions.length / 3;
		for (let t = 0; t < e.positions.length; t += 3) n.positions.push(e.positions[t] + r[0], e.positions[t + 1] + r[1], e.positions[t + 2] + r[2]), n.normals.push(e.normals[t], e.normals[t + 1], e.normals[t + 2]);
		for (let t = 0; t < e.uvs.length; t++) n.uvs.push(e.uvs[t]);
		for (let t = 0; t < e.colors.length; t++) n.colors.push(e.colors[t]);
		for (let r = 0; r < e.indices.length; r++) n.indices.push(t + e.indices[r]);
	}
	return n;
}
function en() {
	let e = /* @__PURE__ */ new Map(), t = {
		positions: [],
		normals: [],
		indices: []
	};
	function n(e, n) {
		let { model: r } = l("", [], (t) => {
			let r = (n, r, i, a, o) => {
				t(n.map(([t, n, r]) => [
					t,
					n - e.radius,
					r
				]), r, i, a, o);
			};
			n ? b(r, e) : y(r, e, !1);
		}, $, t);
		return Qt(r.body.details);
	}
	return {
		emit: (t, r, i) => {
			let { x: a, side: o, radius: s, trackZ: c } = r, l = r.width ?? .235, u = r.pivotZ ?? o * (c - l / 2), d = r.pivotZ === void 0 ? l / 2 : c - o * u, f = [
				o,
				s,
				l,
				d,
				r.segments,
				r.spokes,
				r.alloyColor
			].join(":"), p = {
				...r,
				x: 0,
				trackZ: d
			}, m = e.get(f);
			m || (m = {
				radius: s,
				rotating: n(p, !1),
				caliper: null,
				mounts: []
			}, e.set(f, m)), i ? m.caliper ??= n(p, !0) : b(t, r), m.mounts.push({
				pivot: [
					a,
					s,
					u
				],
				steers: i
			});
		},
		groups: e
	};
}
var tn = 96, nn = /* @__PURE__ */ new Map();
function rn(e, t = 1, n) {
	let r = n?.mode ?? "traffic", i = `${e}:${t}:${r}:${Number(!!n?.animateWheels)}`, a = nn.get(i);
	if (a) return nn.delete(i), nn.set(i, a), a;
	let o = Zt(e), s = n?.animateWheels ? en() : void 0, c = Kt(e, t, s?.emit), l;
	if (c) {
		let { model: n, defaultPaint: i } = c;
		if (r === "traffic" && n.parts.length > 0) {
			let a = $t(n.body.details, n.parts.map((e) => ({
				mesh: e.details,
				pivot: e.pivot
			}))), s = $t(n.body.paint, n.parts.map((e) => ({
				mesh: e.paint,
				pivot: e.pivot
			}))), c = $t(n.body.glass, n.parts.map((e) => ({
				mesh: e.glass,
				pivot: e.pivot
			}))), u = Qt(a), d = Qt(s), f = Qt(c);
			l = {
				kind: e,
				seed: t,
				mode: r,
				spec: o,
				defaultPaint: i,
				body: {
					details: u,
					paint: d,
					glass: f
				},
				parts: [],
				totalTriangles: u.triangleCount + (d?.triangleCount ?? 0) + (f?.triangleCount ?? 0),
				totalVertices: u.vertexCount + (d?.vertexCount ?? 0) + (f?.vertexCount ?? 0)
			};
		} else {
			let a = Qt(n.body.details), s = Qt(n.body.paint), c = Qt(n.body.glass), u = a.triangleCount + (s?.triangleCount ?? 0) + (c?.triangleCount ?? 0), d = a.vertexCount + (s?.vertexCount ?? 0) + (c?.vertexCount ?? 0), f = n.parts.map((e) => {
				let t = Qt(e.details), n = Qt(e.paint), r = Qt(e.glass);
				return u += (t?.triangleCount ?? 0) + (n?.triangleCount ?? 0) + (r?.triangleCount ?? 0), d += (t?.vertexCount ?? 0) + (n?.vertexCount ?? 0) + (r?.vertexCount ?? 0), {
					id: e.id,
					label: e.label,
					group: e.group,
					pivot: e.pivot,
					axis: e.axis,
					maxAngle: e.maxAngle,
					details: t,
					paint: n,
					glass: r
				};
			});
			l = {
				kind: e,
				seed: t,
				mode: r,
				spec: o,
				defaultPaint: i,
				body: {
					details: a,
					paint: s,
					glass: c
				},
				parts: f,
				totalTriangles: u,
				totalVertices: d
			};
		}
	} else {
		let n = Qt(Gt(e, o.paintable ? "details" : "all")), i = o.paintable ? Qt(Gt(e, "paint")) : null;
		l = {
			kind: e,
			seed: t,
			mode: r,
			spec: o,
			defaultPaint: o.defaultPaint,
			body: {
				details: n,
				paint: i,
				glass: null
			},
			parts: [],
			totalTriangles: n.triangleCount + (i?.triangleCount ?? 0),
			totalVertices: n.vertexCount + (i?.vertexCount ?? 0)
		};
	}
	if (s?.groups.size) {
		let e = [...s.groups.values()], { totalTriangles: t, totalVertices: n } = l;
		for (let { rotating: r, caliper: i, mounts: a } of e) {
			let e = a.filter((e) => e.steers).length;
			t += r.triangleCount * a.length + (i?.triangleCount ?? 0) * e, n += r.vertexCount * a.length + (i?.vertexCount ?? 0) * e;
		}
		l = {
			...l,
			wheels: e,
			totalTriangles: t,
			totalVertices: n
		};
	}
	if (nn.size >= tn) {
		let e = nn.keys().next().value;
		e !== void 0 && nn.delete(e);
	}
	return nn.set(i, l), l;
}
function an() {
	nn.clear();
}
function on() {
	return {
		entries: nn.size,
		maxEntries: tn
	};
}
function sn(e, t = 0, n = 1, r = /* @__PURE__ */ new Float32Array(16)) {
	let i = Math.cos(t) * n, a = Math.sin(t) * n;
	return r[0] = i, r[1] = 0, r[2] = -a, r[3] = 0, r[4] = 0, r[5] = n, r[6] = 0, r[7] = 0, r[8] = a, r[9] = 0, r[10] = i, r[11] = 0, r[12] = e[0], r[13] = e[1], r[14] = e[2], r[15] = 1, r;
}
function cn(e, t) {
	let n = t?.defaultMaxInstances ?? 64, r = t?.castShadows ?? !0, i = o(e.getEngine().getDevice()), a = /* @__PURE__ */ new Map(), s = /* @__PURE__ */ new Map(), c = /* @__PURE__ */ new Map(), l = 1, u = !1;
	async function d(t, o, c = n) {
		let l = `${t}:${o}`, d = a.get(l);
		if (d) return d;
		let f = s.get(l);
		if (f) return f;
		let p = (async () => {
			let n = rn(t, o, { mode: "traffic" }), d = await e.add.instancedMesh(n.body.details, c, 0).name(`fleet/${t}/${o}/details`).castShadows(r).build();
			d.setColor(1, 1, 1, 1), d.setInstanceCount(0), i.apply(d, !0, !0);
			let f = null;
			n.body.paint && (f = await e.add.instancedMesh(n.body.paint, c, 0).name(`fleet/${t}/${o}/paint`).castShadows(r).build(), f.setColor(1, 1, 1, 1), f.setInstanceCount(0), i.apply(f, !1, !1));
			let p = null;
			n.body.glass && (p = await e.add.instancedMesh(n.body.glass, c, 0).name(`fleet/${t}/${o}/glass`).castShadows(!1).build(), p.setColor(1, 1, 1, 1), p.setInstanceCount(0), i.apply(p, !1, !0)), i.setLights(u);
			let m = {
				key: l,
				kind: t,
				seed: o,
				maxInstances: c,
				defaultPaint: n.defaultPaint,
				details: d,
				paint: f,
				glass: p,
				ids: [],
				matrices: [],
				paints: []
			};
			return a.set(l, m), s.delete(l), m;
		})();
		return s.set(l, p), p;
	}
	return {
		async preload(e) {
			await Promise.all(e.map((e) => d(e.kind, e.seed ?? 1, e.maxInstances ?? n)));
		},
		async spawn(e) {
			let t = e.seed ?? 1, n = await d(e.kind, t);
			if (n.ids.length >= n.maxInstances) throw Error(`VehicleFleet batch "${n.key}" is full (maxInstances=${n.maxInstances})`);
			let r = l++, i = n.ids.length, a = e.matrix ? new Float32Array(e.matrix) : sn(e.position ?? [
				0,
				0,
				0
			], e.yaw ?? 0, e.scale ?? 1), o = $(e.paint ?? n.defaultPaint);
			return n.ids.push(r), n.matrices.push(a), n.paints.push(o), n.details.setInstanceMatrix(i, a), n.details.setInstanceColor(i, 1, 1, 1, 1), n.details.setInstanceCount(n.ids.length), n.paint && (n.paint.setInstanceMatrix(i, a), n.paint.setInstanceColor(i, o[0], o[1], o[2], 1), n.paint.setInstanceCount(n.ids.length)), n.glass && (n.glass.setInstanceMatrix(i, a), n.glass.setInstanceColor(i, .09, .14, .19, 1), n.glass.setInstanceCount(n.ids.length)), c.set(r, {
				batch: n,
				slot: i
			}), {
				id: r,
				kind: e.kind,
				seed: t
			};
		},
		setPose(e, t) {
			let n = c.get(e.id);
			if (!n) return;
			let { batch: r, slot: i } = n, a = r.matrices[i];
			t instanceof Float32Array ? a.set(t) : sn(t.position, t.yaw ?? 0, t.scale ?? 1, a), r.details.setInstanceMatrix(i, a), r.paint?.setInstanceMatrix(i, a), r.glass?.setInstanceMatrix(i, a);
		},
		setPaint(e, t) {
			let n = c.get(e.id);
			if (!n) return;
			let { batch: r, slot: i } = n, a = $(t);
			r.paints[i] = a, r.paint?.setInstanceColor(i, a[0], a[1], a[2], 1);
		},
		despawn(e) {
			let t = c.get(e.id);
			if (!t) return;
			let { batch: n, slot: r } = t, i = n.ids.length - 1;
			if (r !== i) {
				let e = n.ids[i], t = n.matrices[i], a = n.paints[i];
				n.ids[r] = e, n.matrices[r] = t, n.paints[r] = a, n.details.setInstanceMatrix(r, t), n.details.setInstanceColor(r, 1, 1, 1, 1), n.paint && (n.paint.setInstanceMatrix(r, t), n.paint.setInstanceColor(r, a[0], a[1], a[2], 1)), n.glass && (n.glass.setInstanceMatrix(r, t), n.glass.setInstanceColor(r, .09, .14, .19, 1)), c.set(e, {
					batch: n,
					slot: r
				});
			}
			n.ids.pop(), n.matrices.pop(), n.paints.pop();
			let a = n.ids.length;
			n.details.setInstanceCount(a), n.paint?.setInstanceCount(a), n.glass?.setInstanceCount(a), c.delete(e.id);
		},
		setLightsOn(e) {
			u = e, i.setLights(e);
		},
		setEmergencyLightPhase(e) {
			i.setEmergencyLightPhase(e);
		},
		getStats() {
			let e = 0;
			for (let t of a.values()) t.ids.length !== 0 && (e += 1 + +!!t.paint + +!!t.glass);
			return {
				activeVehicles: c.size,
				batches: a.size,
				drawCalls: e
			};
		},
		destroy() {
			for (let e of a.values()) e.details.destroy(), e.paint?.destroy(), e.glass?.destroy();
			a.clear(), c.clear(), i.destroy();
		}
	};
}
//#endregion
export { Yt as API_VERSION, Jt as PAINT_SWATCHES, qt as VEHICLE_CATALOG, an as clearAssetCache, sn as composeVehicleMatrix, cn as createVehicleFleet, o as createVehicleMaterials, on as getAssetCacheStats, ne as getEmergencyLightPhase, rn as getVehicleAsset, Zt as getVehicleSpec, Xt as listVehicles, $ as rgb, Ut as srgbToLinear, a as vehicleFinishUv };
