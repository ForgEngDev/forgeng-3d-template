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
	turnSignalLeft: 11,
	turnSignalRight: 12,
	alloy: 13,
	warningBlueA: 15,
	headlamp: 16,
	warningBlueB: 17,
	rearPosition: 18,
	tailLamp: 19,
	warningRedB: 20,
	brakeLamp: 21,
	plain: 22
}, r = "#946027", i = (e) => e < 0 ? "turnSignalLeft" : "turnSignalRight", a = .93741, o = .975;
function s(e) {
	return (n[e] + .5) / t;
}
function c(r) {
	let i = [t, 1], s = (e, n) => {
		r.queue.writeTexture({ texture: e }, n, { bytesPerRow: t * 4 }, i);
	}, c = (e, t) => {
		let n = r.createTexture({
			label: e,
			size: i,
			format: "rgba8unorm",
			usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING
		});
		return s(n, t), n;
	}, l = e.flatMap((e) => [
		e,
		e,
		e
	]);
	l[n.brakeLamp] = l[n.tailLamp], l[n.turnSignalLeft] = l[n.headlamp], l[n.turnSignalRight] = l[n.headlamp];
	let u = c("Vozila PBR finishes", Uint8Array.from(l.flatMap(({ roughness: e, metallic: t }) => [
		255,
		Math.round(e / a * 255),
		Math.round(t * 255),
		255
	]))), d = u.createView(), f = new Uint8Array(t * 4);
	for (let e = 3; e < f.length; e += 4) f[e] = 255;
	let p = c("Vozila PBR emissive mask", f), m = p.createView(), h = r.createSampler({
		addressModeU: "repeat",
		magFilter: "linear",
		minFilter: "linear",
		mipmapFilter: "linear"
	}), g = [], _ = [], v = !1, y = !1, b = !1, x = !1, S = !1, C = "off", w = 0, T = (e) => e.refreshMaterialBindings?.();
	function E(e, t, n, r, i) {
		let a = e * 4;
		f[a] = Math.round(t * i), f[a + 1] = Math.round(n * i), f[a + 2] = Math.round(r * i);
	}
	function D() {
		let e = 1.12, t = b ? 3 : 0, r = y ? 3.2 : 0, i = 3.8, a = Math.max(e, t, r, x || S ? i : 0, C === "off" ? 0 : 6.6);
		if (E(n.headlamp, 255, 246, 224, r / a), E(n.tailLamp, 255, 36, 44, r / a), E(n.rearPosition, 255, 4, 9, e / a), E(n.brakeLamp, 255, 8, 12, t / a), E(n.turnSignalLeft, 255, 62, 4, x ? i / a : 0), E(n.turnSignalRight, 255, 62, 4, S ? i / a : 0), E(n.warningBlueA, 25, 117, 255, +(C === "a")), E(n.warningBlueB, 25, 117, 255, +(C === "b")), E(n.warningRedB, 255, 19, 28, +(C === "b")), s(p, f), a !== w) {
			w = a;
			for (let e of g) e.setEmissive(w);
		}
	}
	return D(), {
		apply(e, t = !1, n = !0) {
			let r = e.getMaterial();
			r.setMetallic(n && v ? o : 1), r.setRoughness(a), r.setMetallicRoughnessTexture(d), t && (r.setEmissiveTexture(m), r.setEmissive(w), g.push(r)), r.setTextureSampler(h), n && _.push({
				mesh: e,
				material: r
			}), T(e);
		},
		setReflection(e) {
			for (let { mesh: t, material: n } of _) n.setEmissiveTexture(e), T(t);
		},
		setCovered(e) {
			if (v !== e) {
				v = e;
				for (let { material: e } of _) e.setMetallic(v ? o : 1);
			}
		},
		setLights(e) {
			y !== e && (y = e, D());
		},
		setBrakeLights(e) {
			b !== e && (b = e, D());
		},
		setTurnSignals(e, t) {
			(x !== e || S !== t) && (x = e, S = t, D());
		},
		setEmergencyLightPhase(e) {
			C !== e && (C = e, D());
		},
		destroy() {
			u.destroy(), p.destroy();
		}
	};
}
//#endregion
//#region src/vehicles/vehicleGeometry.ts
var l = "#1d2c36", u = (e) => {
	let t = Math.hypot(...e) || 1;
	return [
		e[0] / t,
		e[1] / t,
		e[2] / t
	];
};
function d(e, t, n, r, i, a) {
	let o = () => ({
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
	for (let e of t) c.set(e.id, e.pivot);
	let d = /* @__PURE__ */ new Map();
	for (let e of c.keys()) d.set(e, {
		details: o(),
		paint: o(),
		glass: o()
	});
	let f = (t) => t === e ? "paint" : t === l ? "glass" : "trim";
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
	return n((e, t, n, i = f(n), a, o = "body") => {
		let [l, d, h] = e, g = d.map((e, t) => e - l[t]), _ = h.map((e, t) => e - l[t]), v = [
			g[1] * _[2] - g[2] * _[1],
			g[2] * _[0] - g[0] * _[2],
			g[0] * _[1] - g[1] * _[0]
		], y = Math.hypot(...v);
		if (y < 1e-7) return;
		let b = v.reduce((e, n, r) => e + n * t[r], 0) < 0, { mesh: x, layer: S } = m(o, n, i), C = c.get(o) ?? [
			0,
			0,
			0
		], w = x.positions.length / 3, T = S === "paint" ? [
			1,
			1,
			1
		] : r(n), E = s(i), D = u(v.map((e) => e / y * (b ? -1 : 1)));
		e.forEach((e, t) => {
			let n = [
				e[0] - C[0],
				e[1] - C[1],
				e[2] - C[2]
			];
			p(x, n, a?.[t] ?? D, T, E);
		});
		for (let t = 1; t < e.length - 1; t++) x.indices.push(w, w + t + +!!b, w + t + +!b);
	}, (e, t, n, a = f(n), o = "body") => {
		let { mesh: l, layer: u } = m(o, n, a), d = c.get(o) ?? [
			0,
			0,
			0
		], h = l.positions.length / 3, g = u === "paint" ? [
			1,
			1,
			1
		] : r(n), _ = s(a);
		for (let n = 0; n < i.positions.length; n += 3) p(l, [
			e[0] + i.positions[n] * t[0] - d[0],
			e[1] + i.positions[n + 1] * t[1] - d[1],
			e[2] + i.positions[n + 2] * t[2] - d[2]
		], i.normals.slice(n, n + 3), g, _);
		for (let e of i.indices) l.indices.push(h + e);
	}, e, a), {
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
var f = (e, t, n) => e + (t - e) * n, p = (e, t) => [
	e[0] - t[0],
	e[1] - t[1],
	e[2] - t[2]
], m = (e, t) => [
	e[1] * t[2] - e[2] * t[1],
	e[2] * t[0] - e[0] * t[2],
	e[0] * t[1] - e[1] * t[0]
], h = (e, t) => e[0] * t[0] + e[1] * t[1] + e[2] * t[2];
function g(e, t, n) {
	return Array.from({ length: n + 1 }, (r, i) => f(e, t, i / n));
}
function _(e, t, n, r, i, a, o, s) {
	let c = n[n.length - 1], l = r[r.length - 1], d = 1e-4, f = r.map((e) => n.map((a) => {
		let o = u(m(p(t(Math.min(c, a + d), e), t(Math.max(n[0], a - d), e)), p(t(a, Math.min(l, e + d)), t(a, Math.max(r[0], e - d)))));
		return {
			point: t(a, e),
			normal: h(o, i) < 0 ? o.map((e) => -e) : o
		};
	}));
	for (let t = 1; t < r.length; t++) for (let r = 1; r < n.length; r++) {
		let n = [
			f[t - 1][r - 1],
			f[t - 1][r],
			f[t][r],
			f[t][r - 1]
		];
		e(n.map((e) => e.point), i, a, o, n.map((e) => e.normal), s);
	}
}
function v(e, t, n, r = 20) {
	let i = (e, n) => {
		let [r, i, a, o] = t[e];
		return [
			r,
			i + a * Math.sin(n),
			o * Math.cos(n)
		];
	}, a = (e, n) => {
		let [, , r, a] = t[e];
		return u(m(p(i(Math.min(t.length - 1, e + 1), n), i(Math.max(0, e - 1), n)), [
			0,
			r * Math.cos(n),
			-a * Math.sin(n)
		]));
	}, o = g(0, 2 * Math.PI, r);
	for (let r = 1; r < t.length; r++) {
		let s = f(t[r - 1][0], t[r][0], .5);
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
function y(e, t, n, r, i, a, o = 10) {
	let s = u(p(n, t)), c = u(m(s, Math.abs(s[1]) < .9 ? [
		0,
		1,
		0
	] : [
		1,
		0,
		0
	])), l = u(m(s, c)), d = g(0, 2 * Math.PI, o).map((e) => [
		c[0] * Math.cos(e) + l[0] * Math.sin(e),
		c[1] * Math.cos(e) + l[1] * Math.sin(e),
		c[2] * Math.cos(e) + l[2] * Math.sin(e)
	]), f = (e, t) => [
		e[0] + r * t[0],
		e[1] + r * t[1],
		e[2] + r * t[2]
	];
	for (let r = 1; r < d.length; r++) {
		let o = d[r - 1], s = d[r];
		e([
			f(t, o),
			f(n, o),
			f(n, s),
			f(t, s)
		], o, i, a, [
			o,
			o,
			s,
			s
		]);
	}
	e(d.slice(0, -1).map((e) => f(t, e)), s.map((e) => -e), i, a), e(d.slice(0, -1).map((e) => f(n, e)), s, i, a);
}
//#endregion
//#region src/vehicles/wheels.ts
var b = (e, t) => x(e, t);
function x(e, t, n = !0) {
	let { x: r, side: i, trackZ: a, radius: o, width: s = .235, segments: c = 28, spokes: l = 5, alloyColor: u = "#cfd5d8" } = t, d = "#1e2125", f = "#272a2f", p = "#23282e", m = "#30363c", h = o * .71, g = o * .75, _ = o * .16, v = a - s, y = a - .022, b = a, x = a - .056, C = a - .088, w = [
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
			b - .004,
			f,
			"rubber",
			!0
		],
		[
			g,
			b,
			f,
			"rubber",
			!0
		],
		[
			g,
			b + .005,
			p,
			"trim",
			!0
		],
		[
			h,
			b + .004,
			u,
			"alloy",
			!0
		],
		[
			h * .96,
			x,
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
	], "#757d82", "alloy"), n && S(e, t);
	let D = (b - .002) * i, O = (b - .016) * i, k = (x + .008) * i;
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
			(b - .006) * i
		];
	}), A = Array.from({ length: 14 }, (e, t) => {
		let n = t * 2 * Math.PI / 14;
		return [
			r + Math.cos(n) * _ * .62,
			o + Math.sin(n) * _ * .62,
			(b + .002) * i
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
function S(e, { x: t, side: n, trackZ: r, radius: i }) {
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
function C(e, t, n, r, i, a, o) {
	return Array.from({ length: o + 1 }, (s, c) => {
		let l = i + (a - i) * c / o;
		return [e + n * Math.cos(l), t + r * Math.sin(l)];
	});
}
var w = Math.PI, T = C(.35, .5, .25, .414, .22 * w, 1.78 * w, 14), E = [
	[.1, .913],
	...C(.3, .706, .21, .207, w / 2, -w / 2, 9),
	[.1, .499]
], D = [[.1, .06], [.1, .913]], O = {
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
		D,
		E,
		[
			[.1, .499],
			...C(.302, .29, .247, .209, w / 2, -w / 2, 10),
			[.1, .081]
		]
	],
	C: [.66, T],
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
	O: [.73, C(.365, .5, .267, .414, 0, 2 * w, 20)],
	P: [
		.6,
		D,
		E
	],
	R: [
		.64,
		D,
		E,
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
		...C(.34, .287, .237, .205, w, 2 * w, 12),
		[.577, .913]
	]]
};
function k(e) {
	let t = (e, t) => {
		let n = Math.hypot(t[0] - e[0], t[1] - e[1]);
		return [(e[1] - t[1]) / n, (t[0] - e[0]) / n];
	}, n = e.length - 1, r = Math.hypot(e[0][0] - e[n][0], e[0][1] - e[n][1]) < 1e-5;
	return e.map(([i, a], o) => {
		let s = o === 0 ? r ? e[n - 1] : void 0 : e[o - 1], c = o === n ? r ? e[1] : void 0 : e[o + 1], l = s ? t(s, [i, a]) : t([i, a], c), u = c ? t([i, a], c) : l, d = Math.hypot(l[0] + u[0], l[1] + u[1]) || 1, f = (l[0] + u[0]) / d, p = (l[1] + u[1]) / d, m = .075 / Math.max(.59, f * u[0] + p * u[1]);
		return [[i + f * m, a + p * m], [i - f * m, a - p * m]];
	});
}
function ee(e, t, n) {
	let r = Array.from(t.normalize("NFC"), (e) => {
		let t = O[e];
		if (!t) throw Error("Missing vehicle lettering glyph: " + e);
		return t;
	}), i = .064, a = r.reduce((e, [t]) => e + t + i, -.064), o = n.width / a, s = -n.width / 2;
	for (let [t, ...a] of r) {
		for (let t of a) {
			let r = k(t).map((e) => e.map(([e, t]) => n.point(s + e * o, t * n.height)));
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
var A = 1e-10;
function te(e) {
	let [t, ...n] = e;
	return n.reduce((e, r, i) => {
		let a = n[i + 1];
		return a ? e + (r[0] - t[0]) * (a[1] - t[1]) - (r[1] - t[1]) * (a[0] - t[0]) : e;
	}, 0);
}
function j(e) {
	return [
		Math.min(...e.map(([e]) => e)),
		Math.min(...e.map(([, e]) => e)),
		Math.max(...e.map(([e]) => e)),
		Math.max(...e.map(([, e]) => e))
	];
}
function M(e, t) {
	return e[0] < t[2] && t[0] < e[2] && e[1] < t[3] && t[1] < e[3];
}
function ne(e, t, n) {
	return [
		e[0] + (t[0] - e[0]) * n,
		e[1] + (t[1] - e[1]) * n,
		e[2] + (t[2] - e[2]) * n
	];
}
function N(e, t = 0) {
	let n = (e) => [e[(t + 1) % 3], e[(t + 2) % 3]], r = [], i = [], a = (...e) => {
		r.push(e);
	};
	function o(e = 0) {
		return (t, r, a, o) => {
			let s = t.map(n), c = te(s);
			Math.abs(c) <= A || (c < 0 && s.reverse(), i.push({
				points: s,
				bounds: j(s),
				color: a,
				finish: o,
				order: e
			}));
		};
	}
	function s() {
		i.sort((e, t) => t.order - e.order);
		for (let [t, a, o, s, c, l] of r) {
			let r = j(t.map(n)), u = i.filter((e) => M(r, e.bounds));
			if (!u.length) {
				e(t, a, o, s, c, l);
				continue;
			}
			let d = (t, r, i) => {
				let o = t.map((e) => n(e.position)), s = t.filter((e, t) => {
					let n = o[(t + o.length - 1) % o.length], r = o[(t + 1) % o.length];
					return Math.abs(te([
						n,
						o[t],
						r
					])) > A;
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
						if (!M(j(i.map((e) => n(e.position))), e.bounds)) {
							t.push(i);
							continue;
						}
						let r = [], a = i;
						for (let t = 0; t < e.points.length && a.length >= 3; t++) {
							let i = e.points[t], o = e.points[(t + 1) % e.points.length], s = (e) => {
								let [t, r] = n(e.position), a = (o[0] - i[0]) * (r - i[1]) - (o[1] - i[1]) * (t - i[0]);
								return Math.abs(a) <= A ? 0 : a;
							}, c = [], l = [], u = a[a.length - 1], d = s(u);
							for (let e of a) {
								let t = s(e);
								if (d * t < 0) {
									let n = d / (d - t), r = {
										position: ne(u.position, e.position, n),
										normal: u.normal && e.normal ? ne(u.normal, e.normal, n) : void 0
									};
									c.push(r), l.push(r);
								}
								t >= 0 && c.push(e), t <= 0 && l.push(e), u = e, d = t;
							}
							l.length >= 3 && r.push(l), a = c;
						}
						if (a.length < 3 || Math.abs(te(a.map((e) => n(e.position)))) <= A) {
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
function P(e, t, n, r, i, a, o, s, c = () => !1) {
	let l = N(e, r), u = (e, r, i, a, o, s) => [
		[i, o],
		[a, o],
		[a, s],
		[i, s]
	].map(([i, a]) => {
		let o = [
			0,
			0,
			0
		];
		return o[e] = t[e] + r * n[e] / 2, o[(e + 1) % 3] = i, o[(e + 2) % 3] = a, o;
	});
	for (let d of [
		0,
		1,
		2
	]) {
		let f = (d + 1) % 3, p = (d + 2) % 3;
		for (let m of [-1, 1]) {
			if (c(d, m)) continue;
			let h = [
				0,
				0,
				0
			];
			h[d] = m;
			let g = u(d, m, t[f] - n[f] / 2, t[f] + n[f] / 2, t[p] - n[p] / 2, t[p] + n[p] / 2);
			(d === r && m === i ? l.skin : e)(g, h, a, o, void 0, s);
		}
	}
	let d = (e, t, n, a, o, s, c = 0) => {
		let d = [
			0,
			0,
			0
		];
		d[r] = i, l.add(c)(u(r, i, e, t, n, a), d, o, s);
	};
	return {
		...l,
		rect: d
	};
}
//#endregion
//#region src/vehicles/emergencyLights.ts
function re(e) {
	if (!Number.isFinite(e) || e < 0) return "off";
	let t = e % 1.2;
	return t < .21 ? "a" : t >= .6 && t < .81 ? "b" : "off";
}
function F(e, t, n, r) {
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
var I = (e, t, n) => e + (t - e) * n, ie = (e) => {
	let t = Math.hypot(...e) || 1;
	return [
		e[0] / t,
		e[1] / t,
		e[2] / t
	];
};
function L(e, t) {
	let n = Math.imul(e | 0, 374761393) + Math.imul(t | 0, 668265263) | 0;
	return n = Math.imul(n ^ n >>> 13, 1274126177), ((n ^ n >>> 16) >>> 0) / 4294967296;
}
var R = {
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
}, z = "#161a20", B = "#242a31", ae = "#20252b", oe = "#2f4e68", se = "#1d2c36", ce = "#c6ced2", le = "#e6e5dc";
function V(e, t) {
	let n = R[e];
	return t === 1 ? n[0] : n[Math.floor(L(t, e.charCodeAt(0) * 31) * n.length)];
}
function ue(e) {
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
function H(e, t, n, a, o) {
	let s = .42, c = 1.48, l = L(a, 11) > .5 ? "#e9b64b" : ce;
	t([
		0,
		.47,
		0
	], [
		10.6,
		.12,
		2.38
	], ae, "trim", "body");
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
		], oe, "trim", "body"), t([
			n - .19,
			1.1,
			r * .8
		], [
			.1,
			.58,
			.72
		], oe, "trim", "body"));
	}
	t([
		4.72,
		1.1,
		-.58
	], [
		.55,
		.46,
		1.05
	], B, "trim", "body"), t([
		4.22,
		1.1,
		-.62
	], [
		.12,
		.58,
		.48
	], oe, "trim", "body"), t([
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
	], le, "plain", "body"), t([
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
	], B, "trim", "body");
	let u = [-3.15, 3.15];
	for (let r of [-1, 1]) {
		let i = r * 1.24, a = r * 1.17, l = r > 0 ? [[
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
		for (let t = 1; t < d.length; t++) {
			let o = d[t - 1], f = d[t], p = (o + f) * .5, m = u.some((e) => Math.abs(p - e) < .5800000000000001), h = l.find(([e, t]) => p > e && p < t);
			if (h) {
				let t = h[2], a = N(e, 2);
				a.skin([
					[
						o,
						.48,
						i
					],
					[
						f,
						.48,
						i
					],
					[
						f,
						1.33,
						i
					],
					[
						o,
						1.33,
						i
					]
				], [
					0,
					0,
					r
				], n, "paint", void 0, t), a.skin([
					[
						o,
						1.33,
						i
					],
					[
						f,
						1.33,
						i
					],
					[
						f,
						2.86,
						i
					],
					[
						o,
						2.86,
						i
					]
				], [
					0,
					0,
					r
				], se, "glass", void 0, t);
				for (let [e, t] of [[o, o + .04], [f - .04, f]]) a.add()([
					[
						e,
						.54,
						i
					],
					[
						t,
						.54,
						i
					],
					[
						t,
						2.88,
						i
					],
					[
						e,
						2.88,
						i
					]
				], [
					0,
					0,
					r
				], z, "trim");
				a.draw();
				continue;
			}
			let g = m ? 1.08 : s;
			m || e([
				[
					o,
					g,
					i
				],
				[
					f,
					g,
					i
				],
				[
					f,
					g + .26,
					i
				],
				[
					o,
					g + .26,
					i
				]
			], [
				0,
				0,
				r
			], z, "trim", void 0, "body");
			let _ = m ? g : g + .26;
			e([
				[
					o,
					_,
					i
				],
				[
					f,
					_,
					i
				],
				[
					f,
					1.3399999999999999,
					i
				],
				[
					o,
					1.3399999999999999,
					i
				]
			], [
				0,
				0,
				r
			], n, "paint", void 0, "body"), e([
				[
					o,
					1.3399999999999999,
					i
				],
				[
					f,
					1.3399999999999999,
					i
				],
				[
					f,
					c,
					i
				],
				[
					o,
					c,
					i
				]
			], [
				0,
				0,
				r
			], le, "plain", void 0, "body"), e([
				[
					o,
					s,
					a
				],
				[
					o,
					c,
					a
				],
				[
					f,
					c,
					a
				],
				[
					f,
					s,
					a
				]
			], [
				0,
				0,
				-r
			], ae, "trim", void 0, "body");
			let v = (t, n, a, o) => e([
				[
					t,
					c,
					i
				],
				[
					n,
					c,
					i
				],
				[
					n,
					2.88,
					i
				],
				[
					t,
					2.88,
					i
				]
			], [
				0,
				0,
				r
			], a, o);
			v(o, o + .035, z, "trim"), v(o + .035, f - .035, se, "glass"), v(f - .035, f, z, "trim");
		}
		t([
			0,
			2.96,
			i - r * .025
		], [
			10.52,
			.18,
			.06
		], le, "plain", "body");
		for (let n of u) t([
			n,
			1.1,
			i - r * .02
		], [
			1.18,
			.08,
			.06
		], z, "trim", "body"), o((t, n, r, i, a) => e(t, n, r, i, a, "body"), {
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
		], z, "trim", "body"), t([
			5.46,
			2.08,
			r * 1.48
		], [
			.16,
			.36,
			.11
		], z, "trim", "body");
	}
	t([
		5.36,
		.63,
		0
	], [
		.22,
		.34,
		2.44
	], z, "trim", "body");
	let d = P(e, [
		5.36,
		1.06,
		0
	], [
		.22,
		.52,
		2.46
	], 0, 1, n, "paint");
	d.rect(.82, .94, -.675, .675, z, "trim");
	for (let e of [-1, 1]) d.rect(.86, 1.02, e * .68, e * 1.12, z, "trim"), d.rect(.88, .96, e * .71, e * 1.09, "#f8f4e8", "headlamp", 1), d.rect(.97, 1.007, e * .876, e * 1.079, r, i(e), 1);
	d.draw(), e([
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
	], se, "glass", void 0, "body");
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
	], z, "trim");
	let f = P(e, [
		5.26,
		2.84,
		0
	], [
		.18,
		.34,
		2.34
	], 0, 1, z, "trim");
	f.rect(2.75, 2.91, -.78, .78, l, "headlamp"), f.draw();
	let p = 2.68;
	t([
		-5.36,
		.63,
		0
	], [
		.22,
		.34,
		2.44
	], z, "trim", "body");
	let m = P(e, [
		-5.36,
		1.24,
		0
	], [
		.22,
		.88,
		2.46
	], 0, -1, n, "paint");
	t([
		-5.36,
		2.86,
		0
	], [
		.22,
		.34,
		2.36
	], le, "plain", "body");
	let h = N(e);
	h.skin([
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
			p,
			-1.12
		],
		[
			-5.44,
			p,
			1.12
		]
	], [
		-1,
		0,
		0
	], se, "glass");
	let g = (e, t, n, r, i) => {
		let a = 2.6430000000000002;
		h.add(i)([
			[
				0,
				a - t,
				-e
			],
			[
				0,
				a - t,
				e
			],
			[
				0,
				a + t,
				e
			],
			[
				0,
				a + t,
				-e
			]
		], [
			-1,
			0,
			0
		], n, r);
	};
	g(.225, .027, z, "trim", 0), g(.19, .016, "#701824", "brakeLamp", 1), h.draw();
	for (let e of [-1, 1]) m.rect(.92, 1.6, e * .94, e * 1.16, z, "trim"), m.rect(.995, 1.205, e * .99, e * 1.11, "#b81d2a", "rearPosition", 1), m.rect(1.256, 1.515, e * .99, e * 1.11, "#701824", "brakeLamp", 1), m.rect(1.21, 1.248, e * .99, e * 1.11, r, i(e), 1);
	m.draw();
}
function de(e, t, n, a, o) {
	let s = L(a, 23) > .4 ? ce : "#475058";
	t([
		-.25,
		.82,
		0
	], [
		6.4,
		.34,
		1.48
	], B, "trim", "body"), t([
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
	], z, "trim", "body");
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
	], z, "trim", "body"), t([
		.2,
		.88,
		e * .9
	], [
		.08,
		.58,
		.7
	], z, "trim", "body");
	t([
		1.35,
		1.56,
		0
	], [
		2.4,
		.12,
		2.2
	], ae, "trim", "body"), t([
		2.35,
		2.02,
		0
	], [
		.62,
		.44,
		2.15
	], B, "trim", "body"), t([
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
	], oe, "trim", "body"), t([
		1.22,
		2.42,
		e * .58
	], [
		.14,
		.66,
		.48
	], oe, "trim", "body");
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
		let i = r * 1.22;
		t([
			.74,
			2.32,
			i - r * .05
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
		], z, "trim", "body"), t([
			2,
			1.16,
			r * 1.16
		], [
			.74,
			.12,
			.22
		], "#8f989e", "alloy", "body");
		let a = r < 0 ? "doorFL" : "doorFR", s = P(e, [
			2,
			1.835,
			i - r * .04
		], [
			1.4,
			1.05,
			.08
		], 2, r, n, "paint", a);
		s.rect(1.37, 1.59, 2.0725, 2.1275, z, "trim"), s.draw(), t([
			2,
			3.32,
			i - r * .04
		], [
			1.4,
			.16,
			.08
		], n, "paint", a), t([
			1.345,
			2.8,
			i - r * .04
		], [
			.09,
			.88,
			.08
		], z, "trim", a), t([
			2.655,
			2.8,
			i - r * .04
		], [
			.09,
			.88,
			.08
		], z, "trim", a), e([
			[
				1.39,
				2.36,
				i
			],
			[
				2.61,
				2.36,
				i
			],
			[
				2.61,
				3.24,
				i
			],
			[
				1.39,
				3.24,
				i
			]
		], [
			0,
			0,
			r
		], se, "glass", void 0, a), t([
			2.58,
			2.76,
			r * 1.38
		], [
			.12,
			.06,
			.34
		], z, "trim", a), t([
			2.62,
			2.66,
			r * 1.54
		], [
			.18,
			.56,
			.12
		], z, "trim", a);
		for (let t of [-2.9, 1.98]) o((t, n, r, i, a) => e(t, n, r, i, a, "body"), {
			x: t,
			side: r,
			trackZ: 1.18,
			radius: .52,
			width: .32,
			segments: 24,
			spokes: 6
		}, t > 0);
	}
	let c = P(e, [
		2.995,
		1.505,
		0
	], [
		.53,
		1.67,
		2.42
	], 0, 1, n, "paint");
	c.rect(.67, 1.05, -1.21, 1.21, z, "trim"), c.rect(1.13, 2.31, -.81, .81, z, "trim");
	for (let e = 0; e < 5; e++) {
		let t = 1.24 + e * .22, n = I(.68, .79, e / 4);
		c.rect(t - .0325, t + .0325, -n, n, s, "alloy", 1);
	}
	for (let t of [-1, 1]) {
		c.rect(.89, 1.11, t * .72, t * 1.16, z, "trim", 1), c.rect(.925, 1.035, t * .75, t * 1.13, "#f8f4e8", "headlamp", 2), c.rect(1.052, 1.092, t * .879, t * 1.112, r, i(t), 2);
		let n = P(e, [
			-3.42,
			.88,
			t * .84
		], [
			.08,
			.18,
			.36
		], 0, -1, z, "trim");
		n.rect(.83, .93, t * .861, t * .988, "#b81d2a", "rearPosition"), n.rect(.83, .93, t * .67, t * .825, "#701824", "brakeLamp"), n.rect(.939, .968, t * .726, t * .981, r, i(t)), n.draw();
	}
	c.draw(), e([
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
	], se, "glass", void 0, "body"), t([
		2.92,
		3.36,
		0
	], [
		.32,
		.16,
		2.28
	], z, "trim", "body");
}
function fe(e, t, n, a, o) {
	let s = L(a, 41) > .5 ? "#e5b842" : "#2b5c8f";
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
	], n, "paint", "body");
	let c = P(e, [
		-.054,
		3.96,
		0
	], [
		10.988,
		.12,
		2.52
	], 0, -1, n, "paint");
	c.rect(3.929, 3.983, -.205, .205, "#701824", "brakeLamp"), c.draw();
	for (let r of [-1, 1]) {
		let i = P(e, [
			-.03,
			2.575,
			r * 1.22
		], [
			10.94,
			2.65,
			.08
		], 2, r, n, "paint", "body", (e, t) => e === 1 && t > 0 || e === 0 && t > 0);
		i.rect(-5.5, 5.44, 1.32, 1.44, s, "plain");
		for (let e = 0; e < 9; e++) {
			let t = -4.8 + e * 1.2;
			i.rect(t - .025, t + .025, 1.27, 3.9, "#b8bec2", "alloy", 1);
		}
		i.draw(), t([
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
		]) o((t, n, r, i, a) => e(t, n, r, i, a, "body"), {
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
	], B, "trim", "body"), t([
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
	for (let t of [-1, 1]) {
		let n = P(e, [
			-5.68,
			.92,
			t * .96
		], [
			.08,
			.2,
			.46
		], 0, -1, z, "trim");
		n.rect(.865, .975, t * .979, t * 1.143, "#b81d2a", "rearPosition"), n.rect(.865, .975, t * .784, t * .96, "#701824", "brakeLamp"), n.rect(.981, 1.014, t * .84, t * 1.088, r, i(t)), n.draw();
	}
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
	], ce, "alloy", r), t([
		-5.61,
		2.58,
		e * .92
	], [
		.04,
		2.46,
		.04
	], ce, "alloy", r);
}
function pe(e, t, n, a = !1, o = b) {
	let s = -2.55, c = 2.16, l = .99, u = .44, d = .92, f = 1.26, p = 2.04, m = 1.67, h = .73, g = .22, _ = 1.16, v = .43, y = [-1.58, 1.62], x = [
		0,
		1,
		0
	], S = [
		1,
		0,
		0
	], C = [
		-1,
		0,
		0
	], w = (e, t, n) => Array.from({ length: n + 1 }, (r, i) => I(e, t, i / n)), T = [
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
	function E(t, n, r, i, a, o, s, c = e) {
		let l = r.map((e) => n.map((a) => {
			let o = 1e-4, s = t(Math.max(n[0], a - o), e), c = t(Math.min(n[n.length - 1], a + o), e), l = t(a, Math.max(r[0], e - o)), u = t(a, Math.min(r[r.length - 1], e + o)), [d, f, p] = c.map((e, t) => e - s[t]), [m, h, g] = u.map((e, t) => e - l[t]), _ = ie([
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
	let D = (e) => Math.sqrt(Math.max(0, 1 - e * e));
	function O(e, t) {
		let n = Math.max(0, (t - f) / .78), r = Math.max(0, (f - t) / .8200000000000001), i = .073 * Math.max(0, 1 - (e - s) / .46) ** 2;
		return l - .135 * n ** 1.5 - .048 * r ** 2 - i;
	}
	let k = (e, t) => [
		I(m + .14 * (1 - e * e), h + .16 * (1 - e * e), t),
		I(f + .026 * (1 - e * e), p + .13 * D(e), t),
		I(l, .855, t ** 1.5) * e
	], A = (e, t) => {
		let n = 1 - e ** 4, r = I(u, 1.01 + .12 * n, t);
		return [
			c + (.25 + .18 * Math.sin(Math.PI * t * .83)) * n,
			r,
			O(c, r) * e
		];
	}, te = (e, t) => {
		let n = k(e, 0), r = A(e, 1);
		return [
			I(n[0], r[0], t),
			I(n[1], r[1], t) + .055 * Math.sin(Math.PI * t) * (1 - .3 * e ** 2),
			I(n[2], r[2], t)
		];
	}, j = N(e, 1), M = N(e);
	E(te, T, w(0, 1, 7), x, n, "paint", void 0, j.skin), E(A, T, w(0, 1, 9), S, n, "paint", void 0, M.skin);
	function ne(e) {
		if (!a) return 0;
		let t = Math.max(0, Math.min(1, (e + .48) / 1.07));
		return .34 * (1 - t * t * (3 - 2 * t));
	}
	let P = (e, t) => {
		let n = k(e, 1), r = I(-2.5629999999999997 + .1 * (1 - e * e), n[0], t);
		return [
			r,
			n[1] + ne(r),
			O(r, p) * e
		];
	}, re = [
		-2.5629999999999997,
		s,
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
	E(P, T, a ? [
		...re,
		.59,
		h
	].map((e) => (e - re[0]) / (h - re[0])) : [
		0,
		.08,
		.38,
		.72,
		1
	], x, n, "paint");
	let L = (e, t) => {
		let n = P(e, 0);
		return [
			I(s, n[0], t),
			I(2.015, n[1], t),
			n[2]
		];
	}, R = N(e);
	E(L, T, w(0, 1, 5), C, n, "paint", void 0, R.skin), E(k, T, [0, .072], S, z, "trim"), E(k, T, [.925, 1], S, n, "paint");
	let V = w(.072, .925, 8);
	E(k, [
		-1,
		-.97,
		-.92
	], V, S, n, "paint"), E(k, [
		.92,
		.97,
		1
	], V, S, n, "paint"), E(k, T.slice(2, -2), V, S, se, "glass"), E(A, T.slice(1, -1), [
		.04,
		.18,
		.27
	], S, B, "trim", void 0, M.add(1));
	let ue = (e, t) => A(e * I(.48, .55, t), I(.4, .65, t)), H = w(-1, 1, 8);
	E(ue, H, [
		0,
		.5,
		1
	], S, z, "trim", void 0, M.add(2)), E(ue, H, [.3, .39], S, ce, "alloy", void 0, M.add(3)), E(ue, H, [.72, .78], S, ce, "alloy", void 0, M.add(3)), E(A, [
		-.175,
		0,
		.175
	], [.105, .24], S, le, "plain", void 0, M.add(4)), t([
		-.125,
		.46,
		0
	], [
		4.77,
		.14,
		1.42
	], ae, "trim"), t([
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
	], ae, "trim");
	let de = (e) => (t, n) => [
		e,
		n,
		(O(e, n) - .015) * t
	], fe = [
		.56,
		.78,
		1.02,
		f,
		1.54,
		1.78,
		2.015
	];
	E(de(.095), [-1, 1], fe, C, ae, "trim"), E(de(.165), [-1, 1], fe, S, ae, "trim"), t([
		1.37,
		1.12,
		0
	], [
		.39,
		.19,
		1.74
	], B, "trim"), t([
		1.15,
		1.27,
		-.46
	], [
		.07,
		.31,
		.31
	], z, "trim"), E((e, t) => [
		s - (.112 + .024 * Math.sin(Math.PI * t)) * (1 - .76 * e ** 4),
		I(.43 + .05 * e * e, .62, t),
		.893 * e
	], T, [
		0,
		.25,
		.63,
		1
	], C, B, "trim");
	for (let [e, t, n, r, i] of [[
		.165,
		.022,
		z,
		"trim",
		1
	], [
		.134,
		.0135,
		"#701824",
		"brakeLamp",
		2
	]]) {
		let a = 2.061;
		R.add(i)([
			[
				0,
				a - t,
				-e
			],
			[
				0,
				a - t,
				e
			],
			[
				0,
				a + t,
				e
			],
			[
				0,
				a + t,
				-e
			]
		], C, n, r);
	}
	let pe = "#18558a", me = "#f4ce42";
	if (a) {
		t([
			-.38,
			2.487,
			0
		], [
			.245,
			.081,
			1.18
		], z, "trim"), F(t, [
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
		], z, "trim"), F(t, [
			-2.03,
			2.541,
			0
		], [
			.155,
			.057,
			1.04
		], "#428bdd"), E(A, [
			-.42,
			-.34,
			-.26
		], [.54, .605], S, "#2a69be", "warningBlueA", void 0, M.add(6)), E(A, [
			.26,
			.34,
			.42
		], [.54, .605], S, "#2a69be", "warningBlueB", void 0, M.add(6)), ee(j.add(), "AMBULANCE", {
			width: 1.5,
			height: .22,
			color: pe,
			outward: x,
			point: (e, t) => te(-e / .96, .81 - t / .8)
		}), ee(R.add(), "AMBULANCE", {
			width: 1.42,
			height: .18,
			color: pe,
			outward: C,
			point: (e, t) => L(e / .77, .2 + t / .41)
		}), t([
			-1.26,
			.66,
			-.31
		], [
			1.5,
			.15,
			.4
		], ce, "alloy");
		for (let e of [-1.88, -.67]) t([
			e,
			.79,
			-.31
		], [
			.07,
			.29,
			.42
		], ce, "alloy");
		t([
			-1.26,
			.944,
			-.31
		], [
			1.96,
			.063,
			.57
		], ce, "alloy"), t([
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
		], B, "trim"), t([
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
		], B, "trim");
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
	for (let l of [-1, 1]) {
		let b = l < 0 ? "doorFL" : "doorFR", x = l < 0 ? "trunk" : "doorRR", T = [
			0,
			0,
			l
		], D = N(e, 2), j = (e, t, n = 0) => [
			e,
			t,
			l * (O(e, t) + n)
		], P = (e, t) => {
			if (e !== s) return w(e, t, Math.ceil((t - e) / .23));
			let n = -2.09;
			return [...w(s, n, 5), ...w(n, t, Math.ceil((t - n) / .23)).slice(1)];
		}, F = (e, t, r, i, a) => E(j, P(e, t), w(r, i, 5), T, n, "paint", a, D.skin);
		F(s, .208, d, f), E(j, P(s, .208), w(f, p, 8), T, n, "paint", void 0, D.skin), e([
			[
				s,
				.58,
				l * .855
			],
			[
				.135,
				.58,
				l * .91
			],
			[
				.135,
				2.01,
				l * .78
			],
			[
				s,
				2.01,
				l * .77
			]
		], [
			0,
			0,
			-l
		], ae, "trim");
		let ie = (e, t) => [
			s,
			t,
			l * I(.765, O(s, t), e)
		], L = N(e);
		E(ie, [
			0,
			.5,
			1
		], [
			.62,
			.9,
			f,
			1.56,
			1.82,
			p
		], C, n, "paint", void 0, L.skin), F(g, _, d, f, b), F(1.172, m, d, f);
		let R = (e, t) => j(I(g, I(_, .718, t), e), I(f, p, t)), ce = [
			0,
			.055,
			.27,
			.5,
			.73,
			.93,
			1
		], le = w(.065, .92, 7);
		E(R, ce, [0, .065], T, z, "trim", b), E(R, ce, [.92, 1], T, n, "paint", b), E(R, [0, .055], le, T, z, "trim", b), E(R, [.93, 1], le, T, z, "trim", b), E(R, ce.slice(1, -1), le, T, se, "glass", b), E((e, t) => j(I(I(1.172, h, t), k(l, t)[0], e), I(f, p, t)), [
			0,
			.5,
			1
		], w(0, .999, 9), T, n, "paint");
		let V = s;
		for (let t of y) {
			F(V, t - v, u, d);
			let r = (e, n) => {
				let r = t + v * Math.cos(e), i = u + .36 * Math.sin(e);
				return j(r, I(i, d, n), .015 * Math.sin(Math.PI * n) * Math.sin(e));
			}, i = w(0, Math.PI, 18);
			E(r, i, [
				0,
				.13,
				.22
			], T, z, "trim"), E(r, i, [
				.22,
				.38,
				.6,
				.8,
				1
			], T, n, "paint", void 0, D.skin), o(e, {
				x: t,
				side: l,
				trackZ: .953,
				radius: .35,
				width: .215,
				segments: 22
			}, t > 0), V = t + v;
		}
		F(V, c, u, d), E((e, t) => {
			let n = te(l, e), r = Math.abs(n[2]) - O(n[0], n[1]);
			return j(n[0], I(d, n[1], t), r * t);
		}, w(0, 1, 7), w(0, 1, 6), T, n, "paint");
		let ue = (e, t, n, r, i, a, o = 0) => D.add(o)([
			[
				e,
				n,
				0
			],
			[
				t,
				n,
				0
			],
			[
				t,
				r,
				0
			],
			[
				e,
				r,
				0
			]
		], T, i, a);
		ue(-1.12, 1.17, .51, .62, B, "trim"), a || ue(-2.27, .04, 1.13, 1.155, B, "trim"), t([
			-.09,
			1.18,
			l * .994
		], [
			.13,
			.035,
			.036
		], z, "trim"), t([
			.46,
			1.18,
			l * .994
		], [
			.14,
			.04,
			.039
		], z, "trim", b), t([
			1.03,
			1.33,
			l * 1.018
		], [
			.12,
			.05,
			.14
		], z, "trim", b);
		let H = (e, t) => [
			1.045 + .115 * Math.cos(e) * Math.cos(t),
			1.365 + .076 * Math.sin(t),
			l * (1.113 + .078 * Math.sin(e) * Math.cos(t))
		];
		E(H, w(0, Math.PI, 10), w(-1.55, 1.55, 8), T, z, "trim", b), E(H, w(Math.PI, 2 * Math.PI, 10), w(-1.55, 1.55, 8), [
			0,
			0,
			-l
		], z, "trim", b), t([
			1.08,
			.83,
			l * .48
		], [
			.4,
			.16,
			.45
		], oe, "trim"), t([
			.9,
			1.1,
			l * .48
		], [
			.11,
			.52,
			.42
		], oe, "trim");
		let de = (e) => (t, n) => {
			let r = I(.7, .75, t) + e, i = I(.84, .92, t) - e, a = l * I(.56 + e, .94 - e, t);
			return A(a, I(r, i, n));
		};
		E(de(0), w(0, 1, 5), [
			0,
			.5,
			1
		], S, z, "trim", void 0, M.add(4));
		let fe = M.add(5);
		E(de(.03), w(0, .66, 4), [
			0,
			.5,
			1
		], S, "#f8f4e8", "headlamp", void 0, fe), E(de(.03), [
			.7,
			.85,
			1
		], [
			0,
			.5,
			1
		], S, r, i(l), void 0, fe);
		let he = (e, t) => {
			let n = O(s, I(.88, 1.61, t));
			return [
				-2.565 - .018 * Math.sin(Math.PI * e),
				I(.88, 1.61, t),
				l * (n - I(.076, .014, e))
			];
		};
		E(he, [0, 1], [
			0,
			.53,
			1
		], C, z, "trim", void 0, L.add());
		let ge = L.add(1);
		E(he, [0, 1], [0, .45], C, "#b81d2a", "rearPosition", void 0, ge), E(he, [0, 1], [
			.52,
			.76,
			1
		], C, "#701824", "brakeLamp", void 0, ge), E(he, [0, 1], [.46, .51], C, r, i(l), void 0, ge), L.draw();
		let _e = (e, t) => [
			-2.569 - .041 * Math.sin(Math.PI * e) * Math.sin(Math.PI * t),
			I(.62, 2.004, t),
			l * I(.007, Math.min(I(.853, .767, t ** 1.4), O(s, I(.62, 2.004, t)) - .086), e)
		];
		if (a) {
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
				let r = e[t - 1], i = e[t], a = (e) => .13 * Math.min(.9, Math.max(.1, e)), o = (e, t) => _e(e, I(r === 0 ? 0 : r + a(e), i === 1 ? 1 : i + a(e), t)), s = t % 3 == 2 ? me : t % 3 == 0 ? "#d94e39" : n, c = r === 0 || i === 1 ? [
					0,
					.5,
					1
				] : [0, 1];
				E(o, [0, .1], c, C, n, "paint", x), E(o, w(.1, .9, 8), c, C, s, s === n ? "paint" : "plain", x), E(o, [.9, 1], c, C, n, "paint", x);
			}
		} else E(_e, w(0, 1, 10), w(0, 1, 12), C, n, "paint", x);
		let ve = (e, t) => {
			let n = _e(e, t);
			return n[0] = -2.5229999999999997, n;
		};
		E(ve, w(0, 1, 5), w(0, 1, 7), S, n, "paint", x);
		for (let t of [0, 1]) e([
			_e(t, 0),
			_e(t, 1),
			ve(t, 1),
			ve(t, 0)
		], [
			0,
			0,
			t === 0 ? -l : l
		], n, "paint", void 0, x);
		for (let t of [0, 1]) e([
			_e(0, t),
			_e(1, t),
			ve(1, t),
			ve(0, t)
		], [
			0,
			t === 0 ? -1 : 1,
			0
		], n, "paint", void 0, x);
		if (t([
			-2.598,
			1.02,
			l * .145
		], [
			.033,
			.048,
			.137
		], z, "trim", x), a) {
			E((e, t) => [
				e,
				p + t * ne(e),
				l * O(e, p)
			], re, [
				0,
				.4,
				1
			], T, n, "paint");
			for (let [e, t] of [[-2.46, .18], [.238, 1.145]]) ue(e, t, 1.01, 1.13, me, "plain"), ue(e, t, 1.13, 1.177, pe, "plain");
			let e = (e, t, n) => j(-1.94 + Math.cos(e) * t - Math.sin(e) * n, 1.555 + Math.sin(e) * t + Math.cos(e) * n), t = w(0, 2 * Math.PI, 6).slice(0, -1), r = .046, i = r * Math.sqrt(3), a = D.add();
			a(t.map((t) => e(t, i, -.046)), T, pe, "plain");
			for (let n of t) a([
				e(n, i, -.046),
				e(n, .215, -.046),
				e(n, .215, r),
				e(n, i, r)
			], T, pe, "plain");
			ee(a, "AMBULANCE", {
				width: 1.6,
				height: .23,
				color: pe,
				outward: T,
				point: (e, t) => j(-.8 + l * e, 1.439 + t)
			});
		}
		D.draw();
	}
	M.draw(), j.draw(), R.draw(), t([
		-2.589,
		.76,
		-.3
	], [
		.024,
		.09,
		.28
	], le, "plain", "trunk");
}
function me(e, t, n, r, i = b) {
	let a = V(e, t);
	return d(a, ue(e), (n, r) => {
		e === "bus" ? H(n, r, a, t, i) : e === "tractor" ? de(n, r, a, t, i) : e === "van" ? pe(n, r, a, !1, i) : fe(n, r, a, t, i);
	}, n, r);
}
//#endregion
//#region src/vehicles/maritimeShape.ts
var he = (e) => {
	let t = Math.hypot(...e) || 1;
	return [
		e[0] / t,
		e[1] / t,
		e[2] / t
	];
};
function ge(e, t) {
	let n = Math.imul(e | 0, 374761393) + Math.imul(t | 0, 668265263) | 0;
	return n = Math.imul(n ^ n >>> 13, 1274126177), ((n ^ n >>> 16) >>> 0) / 4294967296;
}
var _e = [
	"#205d78",
	"#1e3d59",
	"#a33c34",
	"#2c6b58",
	"#d68c2d"
], ve = [
	"#1e4f73",
	"#247f7e",
	"#9e3636",
	"#29425c",
	"#c9852e"
], ye = [
	"#243d54",
	"#2d4c3e",
	"#4a332d",
	"#2c343d",
	"#1e4b66"
], be = [
	"#713d36",
	"#344d56",
	"#774237",
	"#354e45"
], xe = [
	"#c24034",
	"#2b5e8f",
	"#d68d2e",
	"#2d7357",
	"#6b4c3b",
	"#455869",
	"#b8553b"
], U = "#edece4", Se = "#8f2c28", Ce = "#9b744d", we = "#6c767d", Te = "#171c22", W = "#c8d0d4", G = "#1d2c36", Ee = "#d9d4c7";
function De(e, t) {
	let n = e === "bayBoat" ? _e : e === "touristShip" ? ve : e === "tanker" ? be : ye;
	return t === 1 ? n[0] : n[Math.floor(ge(t, e.charCodeAt(0) * 43) * n.length)];
}
function Oe(e, t, n, r, i, a = "plain", o = "paint") {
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
function ke(e, t, n) {
	Oe(e, [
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
	], U, n, Ce, "plain", "paint"), t([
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
	], Te, "trim"), t([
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
	], Ee, "plain"), t([
		-2.4,
		1.72,
		e * 1.24
	], [
		2.8,
		.28,
		.1
	], Ee, "plain");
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
	], G, "glass");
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
	], G, "glass"), t([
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
function Ae(e, t, n) {
	Oe(e, [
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
	], Se, U, Ce, "plain", "plain");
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
	], we, "plain"), t([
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
		], Ee, "plain");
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
		], G, "glass"), t([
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
		], Te, "trim");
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
	], G, "glass");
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
	], G, "glass");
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
	], Te, "trim"), t([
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
function je(e, t, n, r) {
	Oe(e, [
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
	], Se, n, we, "plain", "paint");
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
	], we, "plain"), t([
		16.8,
		4.55,
		0
	], [
		1.1,
		.45,
		1.8
	], Te, "trim");
	let i = 7;
	for (let e = 0; e < 3; e++) {
		let n = -6.8 + e * 6.4;
		for (let e = -1; e <= 1; e++) {
			let a = e * 2.56, o = ge(r, i++) > .35 ? 3 : 2;
			for (let e = 0; e < o; e++) {
				let o = 4.62 + e * 2.48, s = xe[Math.floor(ge(r, i++) * xe.length)];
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
	], G, "glass");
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
	], G, "glass"), t([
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
	], Te, "trim"), t([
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
function Me(e, t, n) {
	Oe(e, [
		[
			-41,
			.9,
			2.85,
			6.05,
			5.4,
			6.5
		],
		[
			-37,
			.3,
			2.7,
			5.85,
			6.25,
			7
		],
		[
			-25,
			0,
			2.7,
			5.8,
			6.8,
			7.25
		],
		[
			20,
			0,
			2.7,
			5.8,
			6.8,
			7.25
		],
		[
			32,
			.35,
			2.8,
			6.12,
			4.9,
			5.8
		],
		[
			39,
			.95,
			3.35,
			6.65,
			2.45,
			3.4
		],
		[
			43,
			2.2,
			4,
			7.1,
			.19,
			.24
		]
	], Se, n, "#52625a");
	for (let e of [
		-2.4,
		-.75,
		.75,
		2.4
	]) {
		t([
			-.8,
			6.18,
			e
		], [
			52,
			.27,
			.31
		], Math.abs(e) > 2 ? "#b9a67c" : "#b5bfc2", "alloy");
		for (let n of [
			-23,
			-10,
			3,
			16,
			24
		]) t([
			n,
			5.99,
			e
		], [
			.42,
			.38,
			.52
		], "#66746d", "plain");
	}
	for (let e of [-5, 5]) {
		for (let n of [
			-19,
			-10,
			-1,
			8,
			17
		]) t([
			n,
			6.02,
			e
		], [
			1.35,
			.46,
			1.05
		], "#a4a69e", "plain");
		t([
			5.4,
			6.13,
			e * .88
		], [
			3.05,
			.66,
			3.15
		], "#856441", "plain"), t([
			3.8,
			6.66,
			e * .94
		], [
			.37,
			.9,
			.45
		], W, "alloy"), t([
			-.5,
			5.98,
			e * 1.39
		], [
			56,
			.32,
			.15
		], U, "plain");
	}
	t([
		-32.1,
		8.3,
		0
	], [
		9.4,
		4.9,
		10.1
	], U, "plain"), t([
		-31.6,
		11.6,
		0
	], [
		7,
		1.7,
		10.9
	], U, "plain");
	let [r, i, a, o, s] = [
		-35.2,
		-28.15,
		12.45,
		13.45,
		5.5
	];
	e([
		[
			i,
			a,
			-s
		],
		[
			i,
			a,
			s
		],
		[
			i,
			o,
			s
		],
		[
			i,
			o,
			-s
		]
	], [
		1,
		0,
		0
	], G, "glass"), e([
		[
			r,
			a,
			-s
		],
		[
			r,
			a,
			s
		],
		[
			r,
			o,
			s
		],
		[
			r,
			o,
			-s
		]
	], [
		-1,
		0,
		0
	], U, "plain");
	for (let n of [-1, 1]) e([
		[
			r,
			a,
			n * s
		],
		[
			i,
			a,
			n * s
		],
		[
			i,
			o,
			n * s
		],
		[
			r,
			o,
			n * s
		]
	], [
		0,
		0,
		n
	], G, "glass"), t([
		-35.4,
		8.15,
		n * 5.3
	], [
		3.9,
		1.18,
		1.34
	], "#d27237", "plain");
	t([
		-31.675,
		13.56,
		0
	], [
		7.28,
		.22,
		11.21
	], U, "plain"), t([
		-37.6,
		13.4,
		0
	], [
		2.4,
		3.4,
		2.15
	], n, "paint"), t([
		-37.6,
		15.15,
		0
	], [
		2.18,
		.34,
		1.98
	], Te, "trim"), t([
		-31.1,
		15,
		0
	], [
		.24,
		2.9,
		.24
	], W, "alloy"), t([
		-31.1,
		16.02,
		0
	], [
		.21,
		.14,
		3.1
	], W, "alloy"), t([
		36.3,
		6.65,
		0
	], [
		2,
		.64,
		2.6
	], "#626e6b", "plain");
}
function Ne(e, t, n, r) {
	let i = De(e, t), a = () => ({
		positions: [],
		normals: [],
		uvs: [],
		colors: [],
		indices: [],
		skipTangentGeneration: !0
	}), o = a(), c = a(), l = a();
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
			mesh: o,
			layer: "details"
		};
	}
	let f = (e, t, r, i = "plain", a) => {
		let [o, c, l] = e, f = c.map((e, t) => e - o[t]), p = l.map((e, t) => e - o[t]), m = [
			f[1] * p[2] - f[2] * p[1],
			f[2] * p[0] - f[0] * p[2],
			f[0] * p[1] - f[1] * p[0]
		], h = Math.hypot(...m);
		if (h < 1e-7) return;
		let g = m.reduce((e, n, r) => e + n * t[r], 0) < 0, { mesh: _, layer: v } = d(r, i), y = _.positions.length / 3, b = v === "paint" ? [
			1,
			1,
			1
		] : n(r), x = s(i), S = he(m.map((e) => e / h * (g ? -1 : 1)));
		e.forEach((e, t) => u(_, e, a?.[t] ?? S, b, x));
		for (let t = 1; t < e.length - 1; t++) _.indices.push(y, y + t + +!!g, y + t + +!g);
	}, p = (e, t, i, a = "plain") => {
		let { mesh: o, layer: c } = d(i, a), l = o.positions.length / 3, f = c === "paint" ? [
			1,
			1,
			1
		] : n(i), p = s(a);
		for (let n = 0; n < r.positions.length; n += 3) u(o, [
			e[0] + r.positions[n] * t[0],
			e[1] + r.positions[n + 1] * t[1],
			e[2] + r.positions[n + 2] * t[2]
		], r.normals.slice(n, n + 3), f, p);
		for (let e of r.indices) o.indices.push(l + e);
	};
	return e === "bayBoat" ? ke(f, p, i) : e === "touristShip" ? Ae(f, p, i) : e === "tanker" ? Me(f, p, i) : je(f, p, i, t), {
		model: {
			body: {
				details: o,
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
var K = "#e9eeeb", Pe = "#213743", q = "#abb7ba", Fe = "#666f74", Ie = "#262d34", Le = "#282e34", Re = "#e9ba43", ze = "#d92e3b", Be = [
	0,
	1,
	0
], Ve = [
	1,
	0,
	0
], He = -11.68, J = 1.16, Ue = [{
	id: "trunk",
	label: "Stern Vehicle Ramp",
	group: "trunk",
	pivot: [
		He,
		J,
		0
	],
	axis: [
		0,
		0,
		1
	],
	maxAngle: 1.66
}];
function We(e, t, n) {
	Oe(e, [
		[
			-11.66,
			-.46,
			.24,
			J,
			3.13,
			3.92
		],
		[
			-10.8,
			-.64,
			.22,
			J,
			3.64,
			4.12
		],
		[
			-8.8,
			-.7,
			.23,
			J,
			3.75,
			4.25
		],
		[
			-4.5,
			-.73,
			.23,
			J,
			3.78,
			4.26
		],
		[
			0,
			-.73,
			.24,
			J,
			3.75,
			4.24
		],
		[
			5.8,
			-.68,
			.24,
			J,
			3.65,
			4.17
		],
		[
			8.68,
			-.53,
			.29,
			J,
			3.25,
			3.82
		],
		[
			10.33,
			-.22,
			.34,
			J,
			2.45,
			3.12
		],
		[
			11.45,
			-.02,
			.45,
			J,
			1.26,
			2.04
		],
		[
			11.96,
			.13,
			.65,
			J,
			.27,
			.67
		],
		[
			12.11,
			.29,
			.77,
			J,
			.035,
			.17
		]
	], "#7b3537", n, Fe, "plain", "paint"), e([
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
			J,
			-.17
		],
		[
			12.11,
			J,
			.17
		],
		[
			12.11,
			.77,
			.035
		]
	], Ve, n, "paint"), t([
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
	], K, "plain");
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
	], Re, "plain", "trunk");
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
		J + e,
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
		f(6.75, 6.42, t) + .21 * (1 - e * e),
		f(4.5, 5.54, t),
		f(2.46, 2.33, t) * e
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
	_(e, r, i, [0, .1], Ve, K, "plain"), _(e, r, i, [.94, 1], Ve, K, "plain");
	for (let t = 1; t < i.length; t++) {
		let n = t % 2 == 1;
		_(e, r, i.slice(t - 1, t + 1), [
			.1,
			.54,
			.94
		], Ve, n ? Ie : Pe, n ? "trim" : "glass");
	}
	t([
		4.75,
		4.32,
		0
	], [
		4.3,
		.42,
		4.82
	], K, "plain"), t([
		3.06,
		4.97,
		0
	], [
		.155,
		1.12,
		4.57
	], K, "plain"), t([
		4.54,
		5.61,
		0
	], [
		4.25,
		.18,
		4.84
	], K, "plain"), t([
		5.96,
		5.82,
		0
	], [
		.26,
		.22,
		.38
	], Ie, "trim"), y(e, [
		4.15,
		5.65,
		0
	], [
		4.15,
		6.75,
		0
	], .055, q, "alloy"), y(e, [
		4.15,
		6.48,
		-.58
	], [
		4.15,
		6.48,
		.58
	], .035, q, "alloy"), t([
		4.15,
		6.74,
		0
	], [
		.11,
		.12,
		.11
	], K, "headlamp"), t([
		6.46,
		4.12,
		0
	], [
		1.48,
		.17,
		7.72
	], K, "plain");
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
		], Re, "plain"), t([
			4.12,
			2.61,
			i * 3.48
		], [
			2.78,
			2.92,
			.82
		], K, "plain"), t([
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
		], K, "plain");
		let o = (e, t) => [
			f(3.13, r(i, t)[0], e),
			f(4.5, 5.54, t),
			i * f(2.46, 2.33, t)
		];
		_(e, o, [
			0,
			.26,
			.5,
			.72,
			1
		], [0, .1], a, K, "plain"), _(e, o, [
			0,
			.26,
			.5,
			.72,
			1
		], [.94, 1], a, K, "plain");
		for (let [t, n] of [
			[0, .03],
			[.28, .307],
			[.54, .566],
			[.79, .816],
			[.97, 1]
		]) _(e, o, [t, n], [.1, .94], a, Ie, "trim");
		for (let [t, n] of [
			[.03, .28],
			[.307, .54],
			[.566, .79],
			[.816, .97]
		]) _(e, o, [t, n], [
			.1,
			.54,
			.94
		], a, Pe, "glass");
		t([
			3.3,
			5.52,
			i * 2.38
		], [
			.24,
			.11,
			.13
		], i < 0 ? ze : "#36c071", i < 0 ? "tailLamp" : "headlamp"), t([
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
		], Ie, "trim");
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
		]) y(e, [
			t,
			1.3,
			i * 3.79
		], [
			t,
			2.06,
			i * 3.79
		], .04, q, "alloy", 8);
		for (let [t, n] of [
			[9.25, 3.2],
			[10.95, 2.18],
			[11.86, .53]
		]) y(e, [
			t,
			J,
			i * n
		], [
			t,
			2.06,
			i * n
		], .038, q, "alloy", 8);
		for (let t of [1.68, 2.06]) y(e, [
			-10.65,
			t,
			i * 3.79
		], [
			7,
			t,
			i * 3.79
		], .034, q, "alloy", 8), y(e, [
			7,
			t,
			i * 3.79
		], [
			9.25,
			t,
			i * 3.2
		], .034, q, "alloy", 8), y(e, [
			9.25,
			t,
			i * 3.2
		], [
			10.95,
			t,
			i * 2.18
		], .034, q, "alloy", 8), y(e, [
			10.95,
			t,
			i * 2.18
		], [
			11.86,
			t,
			i * .53
		], .034, q, "alloy", 8);
		for (let t of [
			-9.9,
			-6.5,
			-3.1,
			.3,
			3.7,
			7.1
		]) {
			let n = i * (t < -9.5 ? 4.04 : t > 6.5 ? 3.93 : 4.2);
			y(e, [
				t,
				.54,
				n
			], [
				t,
				1.15,
				n
			], .166, Le, "rubber", 12);
		}
		t([
			-11.64,
			1.68,
			i * 2.73
		], [
			.18,
			1.07,
			.25
		], K, "plain"), t([
			-11.738999999999999,
			2.01,
			i * 2.73
		], [
			.04,
			.13,
			.17
		], ze, "tailLamp");
	}
}
function Ge(e, t, n, r, i, a, o) {
	let s = (e, i, a) => [
		t[0] + n[0] * e + r[0] * i + o[0] * a,
		t[1] + n[1] * e + r[1] * i + o[1] * a,
		t[2] + n[2] * e + r[2] * i + o[2] * a
	];
	for (let [t, n, r] of [[
		0,
		.91,
		Ie
	], [
		.91,
		1,
		Re
	]]) {
		let c = a * f(.52, 1, Math.min(1, t * 8)), l = a * f(1, .78, n ** 4);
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
function Ke(e, t, n) {
	v(e, [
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
		return (e >= -1 && e < -.31 || e > .15 && e < 2.25) && r > .06 && r < .94 ? [Pe, "glass"] : r < -.74 ? [Ie, "trim"] : r < -.3 ? [K, "plain"] : [n, "paint"];
	}, 28), t([
		.16,
		1.14,
		0
	], [
		2.65,
		.15,
		1.18
	], Ie, "trim"), t([
		1.13,
		1.54,
		0
	], [
		.24,
		.2,
		1.09
	], Ie, "trim"), v(e, [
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
	], () => [K, "plain"], 24), v(e, [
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
	], (e) => e < -5.33 ? [K, "plain"] : [n, "paint"]);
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
		e(a, Be, K, "plain"), e(a.map(([e, t, n]) => [
			e,
			t - .04,
			n
		]), [
			0,
			-1,
			0
		], K, "plain");
		let o = i * .93;
		y(e, [
			-1.91,
			.058,
			o
		], [
			1.7,
			.058,
			o
		], .058, q, "alloy", 16), y(e, [
			1.7,
			.058,
			o
		], [
			1.96,
			.115,
			o
		], .056, q, "alloy", 14), y(e, [
			1.96,
			.115,
			o
		], [
			2.12,
			.255,
			o
		], .054, q, "alloy", 14);
		for (let t of [-1.2, 1.01]) y(e, [
			t,
			1.04,
			i * .49
		], [
			t,
			.49,
			i * .68
		], .062, q, "alloy"), y(e, [
			t,
			.49,
			i * .68
		], [
			t + .13,
			.092,
			o
		], .061, q, "alloy");
		t([
			-.95,
			2.55,
			i * .476
		], [
			.33,
			.153,
			.102
		], Ie, "trim"), t([
			.45,
			1.34,
			i * .829
		], [
			.13,
			.05,
			.052
		], q, "alloy"), t([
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
		], i < 0 ? ze : "#32c86a", i < 0 ? "tailLamp" : "headlamp");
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
	y(e, [
		-.42,
		2.76,
		0
	], [
		-.42,
		3.25,
		0
	], .075, q, "alloy", 16), y(e, [
		-.42,
		3.06,
		0
	], [
		-.42,
		3.23,
		0
	], .2, Ie, "trim", 16);
	for (let t of g(Math.PI / 5, Math.PI / 5 + 2 * Math.PI, 4).slice(0, -1)) {
		let n = [
			Math.cos(t),
			0,
			Math.sin(t)
		], r = [
			-n[2],
			0,
			n[0]
		];
		Ge(e, [
			-.42 + n[0] * .15,
			3.17,
			n[2] * .15
		], n, r, 4.67, .37, Be);
	}
	y(e, [
		-5.44,
		2.35,
		.01
	], [
		-5.44,
		2.35,
		.27
	], .081, q, "alloy");
	for (let t of g(0, 2 * Math.PI, 3).slice(0, -1)) Ge(e, [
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
	], Ie, "trim"), t([
		1.917,
		.962,
		0
	], [
		.036,
		.128,
		.16
	], K, "headlamp"), t([
		-5.83,
		3.11,
		0
	], [
		.13,
		.07,
		.128
	], K, "headlamp");
}
//#endregion
//#region src/vehicles/roadServiceShape.ts
var Y = "#23272d", X = "#aab7bf", qe = "#1f303c", Je = "#faf4e5", Ye = "#d32d39", Xe = "#d99732", Z = [
	1,
	0,
	0
], Ze = [
	-1,
	0,
	0
], Qe = [
	0,
	1,
	0
];
function $e(e, t, n, a = b) {
	for (let t of [-.67, .66]) for (let n of [-1, 1]) a(e, {
		x: t,
		side: n,
		trackZ: .078,
		radius: .249,
		width: .079,
		segments: 22,
		spokes: 5,
		pivotZ: 0
	}, t > 0);
	v(e, [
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
	], (e, t) => Math.sin(t) < -.67 ? [Y, "trim"] : [n, "paint"]), v(e, [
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
	], () => [Y, "trim"]), _(e, (e, t) => {
		let n = .185 - .045 * ((e - .08) / .37) ** 2;
		return [
			e,
			.333 + .012 * Math.cos(t * Math.PI / 2),
			n * t
		];
	}, g(-.26, .42, 8), g(-1, 1, 8), Qe, Y, "trim"), v(e, [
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
	let o = (e, t) => [
		f(.39, .55, t) + .145 * (1 - e * e) * Math.sin(Math.PI * (.25 + .73 * t)),
		f(.37, .99, t) + .035 * (1 - e * e),
		(.12 + .1 * Math.sin(Math.PI * t * .81)) * e
	], s = N(e);
	_(s.skin, o, g(-1, 1, 14), g(0, 1, 11), Z, n, "paint"), _(e, (e, t) => {
		let n = o(e, t);
		return n[0] -= .045 * (1 - e ** 4), n;
	}, g(-1, 1, 14), g(0, 1, 11), Ze, Y, "trim"), _(e, (e, t) => {
		let n = f(.32, 2.67, e), r = .267 + .023 * (1 - t * t);
		return [
			.66 + r * Math.cos(n),
			.249 + r * Math.sin(n),
			.092 * t
		];
	}, g(0, 1, 13), g(-1, 1, 8), Qe, n, "paint"), v(e, [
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
	], () => [n, "paint"]), v(e, [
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
	], () => [Je, "headlamp"]), v(e, [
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
	], () => [Ye, "rearPosition"]), v(e, [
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
	], Je, "plain");
	for (let n of [-1, 1]) {
		let a = [
			.365,
			1.047,
			n * .3
		];
		y(e, [
			.51,
			1.025,
			n * .09
		], a, .015, X, "alloy"), y(e, a, [
			.365,
			1.047,
			n * .41
		], .022, Y, "rubber"), y(e, [
			.4,
			1.045,
			n * .24
		], [
			.41,
			1.2,
			n * .33
		], .009, X, "alloy"), t([
			.405,
			1.209,
			n * .351
		], [
			.051,
			.07,
			.098
		], Y, "trim"), y(e, [
			.665,
			.253,
			n * .089
		], [
			.49,
			.74,
			n * .091
		], .024, X, "alloy"), y(e, [
			-.69,
			.253,
			n * .09
		], [
			-.37,
			.46,
			n * .113
		], .025, Y, "trim"), _(s.add(), (e, t) => o(n * e, t), g(.61, .91, 6), [
			.56,
			.6,
			.643
		], Z, r, i(n));
		let c = P(e, [
			-.987,
			.647,
			n * .139
		], [
			.061,
			.051,
			.066
		], 0, -1, Y, "trim");
		c.rect(.6295, .6645, n * .121, n * .169, r, i(n)), c.draw();
	}
	s.draw(), y(e, [
		-.925,
		.324,
		.158
	], [
		-.48,
		.313,
		.145
	], .045, Y, "trim"), y(e, [
		-.95,
		.327,
		.159
	], [
		-.91,
		.325,
		.158
	], .036, X, "alloy");
}
var et = [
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
function tt(e, t, n, a = !1, o = b) {
	let s = a ? n : "#dbe0de", c = a ? "paint" : "plain", l = "#fffdf3", u = 1.04, d = a ? 3.19 : 3.36, p = a ? 2.981 : 3.307, m = P(e, [
		-3.35,
		a ? 3.06 : 3.286,
		0
	], [
		.1,
		a ? .2 : .1,
		2.11
	], 0, -1, s, c);
	m.rect(p - .018, p + .018, -.17, .17, Y, "trim", 2), m.rect(p - .0105, p + .0105, -.145, .145, "#701824", "brakeLamp", 3);
	let h = 1.15, v = .09, x = (e) => [
		[
			e,
			u,
			-1.0599999999999998
		],
		[
			e,
			1.1300000000000001,
			-1.15
		],
		[
			e,
			d - v,
			-1.15
		],
		[
			e,
			d,
			-1.0599999999999998
		],
		[
			e,
			d,
			1.0599999999999998
		],
		[
			e,
			d - v,
			h
		],
		[
			e,
			1.1300000000000001,
			h
		],
		[
			e,
			u,
			1.0599999999999998
		]
	], S = x(-3.32), C = x(1.18), w = [N(e, 2), N(e, 2)];
	for (let t = 0; t < S.length; t++) {
		let n = (t + 1) % S.length, r = [
			0,
			(S[t][1] + S[n][1]) / 2 - (d + u) / 2,
			(S[t][2] + S[n][2]) / 2
		];
		(t === 1 ? w[0].skin : t === 5 ? w[1].skin : e)([
			S[t],
			C[t],
			C[n],
			S[n]
		], r, s, c);
	}
	e(C, Z, s, c), t([
		-1.07,
		1.08,
		0
	], [
		4.42,
		.1,
		2.08
	], "#777c7d", "trim"), t([
		-1.08,
		d - .12,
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
	], Y, "trim"), t([
		-3.3,
		.51,
		0
	], [
		.25,
		.17,
		2.2
	], X, "alloy"), t([
		-3.314,
		1.09,
		0
	], [
		.08,
		.1,
		2.19
	], X, "alloy"), t([
		-3.435,
		.77,
		0
	], [
		.035,
		.09,
		.34
	], Je, "plain"), t([
		2.18,
		1.12,
		0
	], [
		2.05,
		.15,
		1.83
	], Y, "trim"), t([
		2.87,
		1.76,
		0
	], [
		.42,
		.32,
		1.84
	], Y, "trim"), t([
		2.59,
		1.99,
		-.49
	], [
		.055,
		.29,
		.29
	], "#353b43", "trim");
	let T = (e, t) => [
		f(3.21, 2.86, t) + .088 * (1 - e ** 2),
		f(1.97, 2.81, t),
		f(1.05, .95, t) * e
	], E = g(-1, 1, 16);
	_(e, T, E, [0, .075], Z, Y, "trim"), _(e, T, E, [.93, 1], Z, n, "paint"), _(e, T, E, [
		.075,
		.33,
		.64,
		.93
	], Z, qe, "glass"), _(e, (e, t) => {
		let n = T(e, 1);
		return [
			f(1.3, n[0], t),
			n[1] + (1 - e * e) * (.116 * Math.sin(Math.PI * t) + .04 * (1 - t)),
			n[2]
		];
	}, E, g(0, 1, 10), Qe, n, "paint"), e([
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
	], Ze, n, "paint");
	let D = (e, t) => {
		let n = T(e, 0);
		return [
			n[0] + .125 * (1 - t) * (1 - e ** 4),
			f(.68, n[1], t),
			n[2] * f(.94, 1, t)
		];
	}, O = N(e);
	_(O.skin, D, E, g(0, 1, 10), Z, n, "paint"), _(O.add(1), D, g(-.73, .73, 8), [
		.3,
		.38,
		.6,
		.68
	], Z, Y, "trim"), _(O.add(1), D, g(-.95, .95, 10), [
		.05,
		.13,
		.22
	], Z, Y, "trim");
	for (let e of [
		.37,
		.47,
		.57,
		.64
	]) _(O.add(2), D, g(-.69, .69, 8), [e, e + .019], Z, X, "alloy");
	if (a) {
		t([
			2.02,
			2.933,
			0
		], [
			.26,
			.14,
			1.49
		], Y, "trim"), F(t, [
			2.03,
			3.026,
			0
		], [
			.23,
			.09,
			1.45
		], "#307fda"), t([
			-2.81,
			d + .082,
			0
		], [
			.265,
			.135,
			1.27
		], Y, "trim"), F(t, [
			-2.82,
			d + .165,
			0
		], [
			.225,
			.062,
			1.23
		], "#307fda"), _(O.add(4), D, [
			-.5,
			-.43,
			-.36
		], [.5, .55], Z, "#2a69be", "warningBlueA"), _(O.add(4), D, [
			.36,
			.43,
			.5
		], [.5, .55], Z, "#2a69be", "warningBlueB");
		for (let e of [-.28, .28]) t([
			-1.01,
			d + .09,
			e
		], [
			4.08,
			.115,
			.073
		], X, "alloy");
		for (let t of g(-2.87, .87, 14)) y(e, [
			t,
			d + .1,
			-.28
		], [
			t,
			d + .1,
			.28
		], .027, X, "alloy", 8);
		ee(m.add(), "FIRE RESCUE", {
			width: 1.76,
			height: .14,
			color: l,
			outward: Ze,
			point: (e, t) => [
				0,
				3.006 + t,
				e
			]
		}), ee(O.add(3), "FIRE RESCUE", {
			width: 1.2,
			height: .133,
			color: l,
			outward: Z,
			point: (e, t) => D(-e / 1.05, .768 + t / 1.29)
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
		], Y, "trim");
		for (let n of [
			-.64,
			-.41,
			-.18
		]) y(e, [
			-3.19,
			1.64,
			n
		], [
			-3.27,
			1.64,
			n
		], .052, X, "alloy"), t([
			-3.234,
			1.92,
			n
		], [
			.023,
			.07,
			.071
		], "#e7ebe9", "plain");
		y(e, [
			-3.15,
			1.73,
			.48
		], [
			-2.64,
			1.73,
			.48
		], .295, "#534646", "rubber", 20), y(e, [
			-3.19,
			1.73,
			.48
		], [
			-3.14,
			1.73,
			.48
		], .319, X, "alloy", 20), y(e, [
			-3.24,
			1.73,
			.48
		], [
			-3.18,
			1.73,
			.48
		], .11, "#935245", "plain");
	}
	for (let u of [-1, 1]) {
		let d = [
			0,
			0,
			u
		], p = u < 0 ? "doorFL" : "doorFR", m = u < 0 ? "trunk" : "doorRR", h = (e, t) => D(u * f(.65, .96, e), f(.31 + .12 * e, .46 + .17 * e, t));
		_(O.add(2), h, g(0, 1, 5), [
			0,
			.5,
			1
		], Z, Y, "trim");
		let v = O.add(3);
		if (_(v, h, g(.09, .64, 4), [
			.18,
			.52,
			.8
		], Z, Je, "headlamp"), _(v, h, [
			.68,
			.8,
			.92
		], [
			.18,
			.52,
			.8
		], Z, r, i(u)), a) {
			let e = w[u < 0 ? 0 : 1].add(), n = (t, n, r) => e([
				[
					-3.2,
					t,
					0
				],
				[
					1.06,
					t,
					0
				],
				[
					1.06,
					n,
					0
				],
				[
					-3.2,
					n,
					0
				]
			], d, r, "plain");
			n(1.163, 1.258, "#f2cb48"), n(1.259, 1.282, l);
			for (let [e, n] of [
				[-2.48, 1.22],
				[-1.12, 1.26],
				[.21, 1.18]
			]) {
				t([
					e,
					1.984,
					u * 1.167
				], [
					n,
					1.35,
					.062
				], Y, "trim"), t([
					e,
					1.984,
					u * 1.201
				], [
					n - .08,
					1.27,
					.026
				], "#798991", "alloy");
				for (let r of g(1.4, 2.56, 12)) t([
					e,
					r,
					u * 1.219
				], [
					n - .093,
					.019,
					.021
				], "#b9c3c4", "alloy");
				t([
					e,
					1.47,
					u * 1.235
				], [
					.22,
					.045,
					.05
				], Y, "trim");
			}
			ee(e, "FIRE RESCUE", {
				width: 2.94,
				height: .257,
				color: l,
				outward: d,
				point: (e, t) => [
					-1.04 + u * e,
					2.776 + t,
					u * 1.161
				]
			});
		} else t([
			-1.07,
			1.19,
			u * 1.156
		], [
			4.26,
			.083,
			.025
		], n, "paint"), t([
			-.99,
			2.82,
			u * 1.155
		], [
			3.58,
			.047,
			.021
		], "#aab5b5", "alloy");
		t([
			-1.07,
			2.12,
			u * 1.065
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
			u * 1.13
		], [
			.115,
			.06,
			.075
		], Xe, "headlamp");
		let y = P(e, [
			-3.38,
			.76,
			u * .9
		], [
			.13,
			.16,
			.32
		], 0, -1, Y, "trim");
		y.rect(.707, .743, u * .775, u * 1.025, Ye, "rearPosition"), y.rect(.7645, .8055, u * .775, u * 1.025, "#701824", "brakeLamp"), y.rect(.81, .838, u * .775, u * 1.025, r, i(u)), y.draw(), t([
			-3.323,
			2.2,
			u * 1.105
		], [
			.08,
			2.14,
			.08
		], X, "alloy");
		let b = a ? 2.06 : 2.2, x = P(e, [
			-3.32,
			b,
			u * .553
		], [
			.088,
			a ? 1.82 : 2.12,
			1.075
		], 0, -1, s, c, m);
		if (a) for (let e of [
			1.23,
			1.46,
			1.69
		]) {
			let t = u * .089, n = u * 1.025;
			x.add()([
				[
					0,
					e,
					t
				],
				[
					0,
					e + .18,
					n
				],
				[
					0,
					e + .27,
					n
				],
				[
					0,
					e + .09,
					t
				]
			], Ze, "#f2cb48", "plain");
		}
		x.draw(), t([
			-3.377,
			b,
			u * .38
		], [
			.029,
			a ? 1.65 : 1.92,
			.04
		], X, "alloy", m), t([
			-3.405,
			1.85,
			u * .27
		], [
			.045,
			.055,
			.18
		], Y, "trim", m), a && t([
			-3.35,
			3.191,
			u * .56
		], [
			.089,
			.056,
			1.08
		], X, "alloy");
		for (let t of [-1.78, 2.42]) {
			let n = .414;
			_(e, (e, r) => {
				let i = f(.479, .535, r);
				return [
					t + i * Math.cos(e),
					n + i * Math.sin(e),
					u * f(1.075, 1.11, r)
				];
			}, g(0, Math.PI, 14), [
				0,
				.35,
				1
			], d, Y, "trim"), o(e, {
				x: t,
				side: u,
				trackZ: 1.069,
				radius: n,
				width: .245,
				segments: 24,
				spokes: 6
			}, t > 0);
		}
		_(e, (e, t) => [
			2.42 + .522 * Math.cos(e),
			f(.414 + .522 * Math.sin(e), 1.137, t),
			u * f(1.088, 1.043, t)
		], g(0, Math.PI, 14), [
			0,
			.35,
			.68,
			1
		], d, n, "paint"), e([
			[
				2.942,
				.414,
				u * 1.088
			],
			[
				3.18,
				.65,
				u * .994
			],
			D(u, .353),
			[
				2.942,
				1.137,
				u * 1.043
			]
		], d, n, "paint"), e([
			[
				1.61,
				.8,
				u * 1.01
			],
			[
				1.898,
				.64,
				u * 1.088
			],
			[
				1.898,
				1.137,
				u * 1.043
			],
			[
				1.61,
				1.135,
				u * 1.064
			]
		], d, n, "paint"), t([
			1.66,
			.72,
			u * .95
		], [
			.5,
			.148,
			.29
		], Y, "trim"), t([
			1.6,
			.53,
			u * .97
		], [
			.32,
			.1,
			.24
		], X, "alloy"), t([
			2.12,
			1.37,
			u * .46
		], [
			.42,
			.16,
			.45
		], "#424d56", "trim"), t([
			1.95,
			1.6,
			u * .46
		], [
			.11,
			.52,
			.42
		], "#424d56", "trim"), e([
			[
				1.3,
				1.125,
				u * 1.04
			],
			[
				1.6,
				1.125,
				u * 1.063
			],
			[
				1.6,
				2.81,
				u * .95
			],
			[
				1.3,
				2.81,
				u * .95
			]
		], d, n, "paint"), e([
			[
				1.61,
				1.135,
				u * 1.064
			],
			[
				3.06,
				1.135,
				u * 1.035
			],
			[
				3.15,
				1.97,
				u * 1.05
			],
			[
				1.61,
				1.97,
				u * 1.068
			]
		], d, n, "paint", void 0, p);
		let S = (e, t) => [
			f(1.61, f(3.15, 2.82, t), e),
			f(1.97, 2.81, t),
			u * f(1.05, .95, t)
		], C = [
			0,
			.065,
			.3,
			.55,
			.75,
			.94,
			1
		];
		_(e, S, C, [0, .055], d, Y, "trim", p), _(e, S, C, [.92, 1], d, n, "paint", p), _(e, S, [0, .065], [.055, .92], d, Y, "trim", p), _(e, S, [.94, 1], [.055, .92], d, Y, "trim", p), _(e, S, C.slice(1, -1), [
			.055,
			.3,
			.6,
			.92
		], d, qe, "glass", p), e([
			[
				3.16,
				1.97,
				u * 1.05
			],
			T(u, 0),
			T(u, 1),
			[
				2.83,
				2.81,
				u * .95
			]
		], d, n, "paint"), e([
			[
				3.075,
				1.135,
				u * 1.035
			],
			D(u, .353),
			T(u, 0),
			[
				3.16,
				1.97,
				u * 1.05
			]
		], d, n, "paint"), t([
			1.83,
			1.86,
			u * 1.07
		], [
			.19,
			.048,
			.041
		], Y, "trim", p), t([
			2.97,
			2.21,
			u * 1.15
		], [
			.14,
			.06,
			.28
		], Y, "trim", p), t([
			3.01,
			2.15,
			u * 1.28
		], [
			.13,
			.28,
			.11
		], Y, "trim", p);
	}
	O.draw(), m.draw();
	for (let e of w) e.draw();
}
//#endregion
//#region src/vehicles/additionalVehicleModels.ts
var nt = {
	ambulance: {
		emit: (e, t, n, r) => pe(e, t, n, !0, r),
		palette: [
			"#e8ece8",
			"#e7e5d7",
			"#d9e3eb"
		],
		parts: ue("van")
	},
	scooter: {
		emit: $e,
		palette: [
			"#4c8b87",
			"#d2a347",
			"#a73f3e",
			"#d3d9d9",
			"#3b5376"
		]
	},
	boxTruck: {
		emit: (e, t, n, r) => tt(e, t, n, !1, r),
		palette: [
			"#33776a",
			"#b46533",
			"#435d81",
			"#96504c",
			"#e3e1d8"
		],
		parts: et
	},
	fireEngine: {
		emit: (e, t, n, r) => tt(e, t, n, !0, r),
		palette: [
			"#bc2529",
			"#a31f27",
			"#cf302b"
		],
		parts: et
	},
	carFerry: {
		emit: We,
		palette: [
			"#22546c",
			"#26806c",
			"#964348",
			"#496473"
		],
		parts: Ue
	},
	helicopter: {
		emit: Ke,
		palette: [
			"#bd482f",
			"#e4923b",
			"#287778",
			"#485e7a"
		]
	}
};
function rt(e) {
	return Object.hasOwn(nt, e);
}
function it(e, t) {
	let n = nt[e], r = n.palette.length, i = (((t | 0) - 1) % r + r) % r;
	return {
		emit: n.emit,
		paint: n.palette[i],
		parts: n.parts ?? []
	};
}
//#endregion
//#region src/vehicles/aircraftShape.ts
var at = (e, t) => [
	e[0] - t[0],
	e[1] - t[1],
	e[2] - t[2]
], ot = (e, t) => [
	e[1] * t[2] - e[2] * t[1],
	e[2] * t[0] - e[0] * t[2],
	e[0] * t[1] - e[1] * t[0]
], st = (e) => {
	let t = Math.hypot(...e) || 1;
	return [
		e[0] / t,
		e[1] / t,
		e[2] / t
	];
};
function ct(e, t) {
	let n = Math.imul(e | 0, 374761393) + Math.imul(t | 0, 668265263) | 0;
	return n = Math.imul(n ^ n >>> 13, 1274126177), ((n ^ n >>> 16) >>> 0) / 4294967296;
}
var lt = [
	"#1e4f82",
	"#b83632",
	"#1f6e6d",
	"#c77d24",
	"#2e3c52"
], ut = "#eeede6", dt = "#c4ccd0", ft = "#cfd5d8", pt = "#161b21", mt = "#c8d0d4", ht = "#1d2c36";
function gt(e) {
	return e === 1 ? lt[0] : lt[Math.floor(ct(e, 91) * lt.length)];
}
function _t(e, t, n) {
	let r = gt(e), i = () => ({
		positions: [],
		normals: [],
		uvs: [],
		colors: [],
		indices: [],
		skipTangentGeneration: !0
	}), a = i(), o = i(), c = i();
	function l(e, t, n, r, i) {
		e.positions.push(t[0], t[1], t[2]), e.normals.push(n[0], n[1], n[2]), e.uvs.push(i, .5), e.colors.push(r[0], r[1], r[2], 1);
	}
	function u(e, t) {
		return t === "glass" ? {
			mesh: c,
			layer: "details"
		} : e === r && t === "paint" ? {
			mesh: o,
			layer: "paint"
		} : {
			mesh: a,
			layer: "details"
		};
	}
	let d = (e, n, r, i = "plain", a) => {
		let [o, c, d] = e, f = c.map((e, t) => e - o[t]), p = d.map((e, t) => e - o[t]), m = [
			f[1] * p[2] - f[2] * p[1],
			f[2] * p[0] - f[0] * p[2],
			f[0] * p[1] - f[1] * p[0]
		], h = Math.hypot(...m);
		if (h < 1e-7) return;
		let g = m.reduce((e, t, r) => e + t * n[r], 0) < 0, { mesh: _, layer: v } = u(r, i), y = _.positions.length / 3, b = v === "paint" ? [
			1,
			1,
			1
		] : t(r), x = s(i), S = st(m.map((e) => e / h * (g ? -1 : 1)));
		e.forEach((e, t) => l(_, e, a?.[t] ?? S, b, x));
		for (let t = 1; t < e.length - 1; t++) _.indices.push(y, y + t + +!!g, y + t + +!g);
	}, f = (e, r, i, a = "plain") => {
		let { mesh: o, layer: c } = u(i, a), d = o.positions.length / 3, f = c === "paint" ? [
			1,
			1,
			1
		] : t(i), p = s(a);
		for (let t = 0; t < n.positions.length; t += 3) l(o, [
			e[0] + n.positions[t] * r[0],
			e[1] + n.positions[t + 1] * r[1],
			e[2] + n.positions[t + 2] * r[2]
		], n.normals.slice(t, t + 3), f, p);
		for (let e of n.indices) o.indices.push(d + e);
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
			let r = Math.max(0, t - 1), a = Math.min(e.length - 1, t + 1), o = at(i(a, n), i(r, n)), [, , s, c] = e[t];
			return st(ot(o, [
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
			color: ht,
			finish: "glass"
		} : e < -10.8 ? {
			color: r,
			finish: "paint"
		} : n < -.18 ? {
			color: dt,
			finish: "plain"
		} : n >= -.18 && n < -.02 ? {
			color: r,
			finish: "paint"
		} : {
			color: ut,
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
		], ht, "glass");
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
		], dt, "plain"), d([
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
		], mt, "alloy");
	};
	for (let e of [-1, 1]) {
		m(3.4, -2.4, 2.35, e * 1.5, .36, -3.8, -6.2, 3.25, e * 15.2, .14, ft, "plain"), d([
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
		], e < 0 ? "#e02a36" : "#2ad66a", e < 0 ? "tailLamp" : "headlamp"), m(-12.2, -15.4, 3.95, e * .65, .16, -15.6, -17.2, 4.25, e * 5.8, .08, ft, "plain");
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
			color: e > 2.9 ? mt : e < -.3 ? "#394048" : r,
			finish: e > 2.9 || e < -.3 ? "alloy" : "paint"
		}), 18), f([
			3.1,
			1.65,
			t
		], [
			.22,
			1.35,
			1.35
		], pt, "trim"), f([
			1.1,
			2.38,
			t
		], [
			2.4,
			.72,
			.34
		], ft, "plain");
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
	], mt, "alloy"), f([
		12.2,
		1.05,
		0
	], [
		.22,
		1.55,
		.22
	], mt, "alloy"), f([
		12.4,
		1.45,
		0
	], [
		.18,
		.18,
		.22
	], "#f8f4e8", "headlamp");
	for (let e of [-1, 1]) x((e, t, n, r, i) => d(e, t, n, r, i), {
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
	], mt, "alloy"), x((e, t, n, r, i) => d(e, t, n, r, i), {
		x: -.6,
		side: e,
		trackZ: 3.55,
		radius: .56,
		width: .28,
		segments: 22,
		spokes: 6
	}), x((e, t, n, r, i) => d(e, t, n, r, i), {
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
				details: a,
				paint: o,
				glass: c
			},
			parts: []
		},
		defaultPaint: r
	};
}
var vt = [
	"#347880",
	"#1e5b88",
	"#b53f36",
	"#c6882c",
	"#2d6e57"
];
function yt(e) {
	return e === 1 ? vt[0] : vt[Math.floor(ct(e, 53) * vt.length)];
}
function bt(e, t, n) {
	let r = yt(e), i = "#e9e8db", a = "#becac5", o = "#33485c", c = () => ({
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
		let a = r === "glass", o = !a && r === "paint", c = a ? d : o ? u : l, f = st(ot(at(e[1], e[0]), at(e[2], e[0]))), m = f[0] * t[0] + f[1] * t[1] + f[2] * t[2] < 0, h = o ? [
			1,
			1,
			1
		] : p(n), g = c.positions.length / 3, _ = s(r);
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
		let a = i === "glass", o = !a && i === "paint", c = a ? d : o ? u : l, f = o ? [
			1,
			1,
			1
		] : p(r), m = c.positions.length / 3, h = s(i);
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
			return st(ot(at(o(Math.min(t + 1, e.length - 1), n), o(Math.max(t - 1, 0), n)), [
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
	], v = Array.from({ length: 5 }, (e, t) => [-2.72 + t * .96, -2.14 + t * .96]), y = _.slice();
	for (let e of v.flat()) {
		let t = _.findIndex((t) => t[0] >= e), n = _[t - 1], r = _[t], i = (e - n[0]) / (r[0] - n[0]);
		y.push([
			e,
			n[1] + (r[1] - n[1]) * i,
			n[2] + (r[2] - n[2]) * i,
			n[3] + (r[3] - n[3]) * i
		]);
	}
	y.sort((e, t) => e[0] - t[0]), g(y, 0, (e, t) => {
		let n = Math.sin(t), o = Math.min(t, Math.PI - t);
		return e > 2.36 && e < 3.65 && n > .24 && n < .98 || o > .035 && o < .46 && v.some(([t, n]) => e > t && e < n) ? {
			color: ht,
			finish: "glass"
		} : n < -.43 ? {
			color: a,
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
		], o, "plain");
		for (let t = 0; t < 4; t++) h([
			-2.25 + t * .96,
			1.46,
			e * .42
		], [
			.32,
			.56,
			.36
		], o, "plain");
	}
	let b = [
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
		let o = (e, n) => {
			let [r, i, a, o, s] = e, [c, l] = b[n];
			return [
				i - a * (1 - c),
				o + l * s,
				t * r
			];
		};
		for (let s = 1; s < e.length; s++) for (let c = 0; c < b.length; c++) {
			let l = (c + 1) % b.length, u = c < 4, d = [
				c === 0 ? .25 : c === 4 ? -.3 : 0,
				u ? 1 : -1,
				t * .02
			];
			m([
				o(e[s - 1], c),
				o(e[s], c),
				o(e[s], l),
				o(e[s - 1], l)
			], d, n ? r : u ? i : a, n ? "paint" : "plain");
		}
		let s = e[e.length - 1];
		for (let e = 1; e < b.length - 1; e++) m([
			o(s, 0),
			o(s, e),
			o(s, e + 1)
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
		], mt, "alloy");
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
		let a = st(at(t, e)), o = st(ot(a, Math.abs(a[1]) > .85 ? [
			1,
			0,
			0
		] : [
			0,
			1,
			0
		])), s = ot(a, o), c = (e, t) => {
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
		], at(c(e, n), e), r, i);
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
			color: mt,
			finish: "alloy"
		} : Math.sin(t) < -.3 ? {
			color: a,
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
			], pt, "trim"), m([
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
		], .048, mt, "alloy"), E([
			-.41,
			.91,
			e * .55
		], [
			-.53,
			.36,
			e * 1.34
		], .073, mt, "alloy"), x((e, t, n, r, i) => m(e, t, n, r, i), {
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
	], .075, mt, "alloy"), h([
		3.26,
		.72,
		0
	], [
		.14,
		.14,
		.14
	], "#f8f4e8", "headlamp"), x((e, t, n, r, i) => m(e, t, n, r, i), {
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
var Q = (e, t, n) => e + (t - e) * n, xt = (e) => {
	let t = Math.hypot(...e) || 1;
	return [
		e[0] / t,
		e[1] / t,
		e[2] / t
	];
}, St = (e, t) => [
	t[0] - e[0],
	t[1] - e[1],
	t[2] - e[2]
], Ct = (e, t) => [
	e[1] * t[2] - e[2] * t[1],
	e[2] * t[0] - e[0] * t[2],
	e[0] * t[1] - e[1] * t[0]
], wt = (e) => [...new Set(e)].sort((e, t) => e - t);
function Tt(e, t) {
	let n = Math.imul(e | 0, 374761393) + Math.imul(t | 0, 668265263) | 0;
	return n = Math.imul(n ^ n >>> 13, 1274126177), ((n ^ n >>> 16) >>> 0) / 4294967296;
}
function Et(e) {
	let t = 1;
	return () => Tt(e, t++);
}
function Dt(e, t) {
	let n = e.findIndex((e) => e[0] >= t), r = Math.max(0, n < 0 ? e.length - 2 : n - 1), i = e[r], a = e[r + 1], o = a[0] - i[0], s = Math.min(1, Math.max(0, (t - i[0]) / o)), c = (t, n) => {
		let r = e[Math.max(0, t - 1)], i = e[t], a = e[Math.min(t + 1, e.length - 1)], o = r === i ? (a[n] - i[n]) / (a[0] - i[0]) : (i[n] - r[n]) / (i[0] - r[0]), s = a === i ? o : (a[n] - i[n]) / (a[0] - i[0]);
		return o * s > 0 ? 2 * o * s / (o + s) : 0;
	};
	return i.slice(1).map((e, t) => {
		let n = s * (1 - s), i = t + 1;
		return Q(e, a[i], s * s * (3 - 2 * s)) + o * n * ((1 - s) * c(r, i) - s * c(r + 1, i));
	});
}
var Ot = [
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
], kt = {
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
}, At = [
	"#889198",
	"#445f74",
	"#a54c3e",
	"#e0ded5",
	"#2f373e",
	"#4c6d61",
	"#7a6a5e",
	"#b58d52"
];
function jt(e, t, n = "civil", r) {
	let i = Et(t + e.charCodeAt(0) * 97), a = e === "suv", o = e === "hatchback", s = e === "wagon", c = e === "coupe", l = e === "luxury", u = t === 1 ? 0 : 1, d = (e) => (i() * 2 - 1) * e * u, f = o ? .9 : s ? 1.02 : a ? .99 : c ? .97 : l ? 1.09 : 1, p = a ? 1.04 : o ? .97 : c ? 1.06 : l ? 1.04 : 1, m = f * (1 + d(.032)), h = p * (1 + d(.025)), g = a ? .11 + d(.018) : c ? -.028 + d(.008) : d(.01), _ = a ? .115 : c ? -.025 : .01, v = (a ? .39 : o ? .33 : c ? .36 : l ? .365 : .345) * (1 + d(.025)), y = v + (a ? .11 : c ? .092 : .1), b = [
		5,
		6,
		7,
		10
	], x = t === 1 ? l ? 10 : c ? 7 : 5 : b[Math.floor(i() * b.length)], S = t === 1 ? l : i() < (l || c ? .65 : .35), C = t === 1 ? c : i() < (c ? .7 : l ? .15 : .38), w = t === 1 || i() < .72, T = s || a, E = o || s || a, D = c, O = c || l, k = (l ? 1.12 : c ? 1.08 : 1) + d(.08), ee = n === "taxi" ? "#eeaf37" : n === "police" ? "#f4f4ed" : t === 1 ? e === "sedan" ? "#889198" : e === "wagon" ? "#5e6b73" : e === "hatchback" ? "#a54c3e" : e === "coupe" ? "#b5282c" : e === "luxury" ? "#1f2a38" : "#4c6d61" : At[Math.floor(i() * At.length)];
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
function Mt(e) {
	let { family: t, scaleX: n, scaleZ: r, liftY: i, bodyLiftY: a } = e, o = Ot.map(([e, t, o, s, c]) => [
		e * n,
		t + i,
		o + a,
		s + a,
		c * r
	]), s = kt[t].map(([e, t, a, o]) => [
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
var Nt = "#1e2329", $ = "#15191e", Pt = "#1b1f24", Ft = "#2c3138", It = "#1d2c36", Lt = "#162028", Rt = "#1e2126", zt = "#c4ccd0";
function Bt(e, t, n, a = b) {
	let { bodyStations: o, cabinStations: s, axles: c, rearDoorX0: l, rearDoorX1: u, frontDoorX0: d, frontDoorX1: f, cabinStart: p, cabinEnd: m, trunkX0: h, trunkX1: g, trunkHalfZ: _ } = Mt(n), { family: v, livery: y, twoDoor: x, scaleX: S, scaleZ: C, liftY: w, bodyLiftY: T, wheelRadius: E, archRadius: D, spokes: O, panoramicRoof: k, darkTrim: A, fullTailBar: te, roofRails: j, rearSpoiler: M, sportWing: ne, quadExhaust: P, grilleWidthScale: re, paint: F } = n, I = v === "sedan" || v === "coupe" || v === "luxury", ie = A ? "#363e47" : zt, L = A ? "trim" : "alloy", R = [
		0,
		.13,
		.17,
		.36,
		.58,
		.74,
		.84,
		.93,
		1
	], z = [
		0,
		.08,
		.17,
		.28,
		.52,
		.76,
		1
	], B = x ? [[d - .006, d], [f, f + .006]] : [
		[l - .006, l],
		[u, d],
		[f, f + .006]
	], ae = x ? [[-.42 * S, -.28 * S]] : [[-.82 * S, -.68 * S], [.02 * S, .16 * S]], oe = (e, t) => e > d && e < f ? t < 0 ? "doorFL" : "doorFR" : !x && e > l && e < u ? t < 0 ? "doorRL" : "doorRR" : "body", se = /* @__PURE__ */ new Map(), ce = /* @__PURE__ */ new Map(), le = (e, t, n) => {
		let r = t.get(n);
		return r || (r = Dt(e, n), t.set(n, r)), r;
	}, V = (e) => le(o, se, e), ue = (e) => le(s, ce, e), H = (e, t, n) => {
		let [r, i, , a] = V(e), o = Math.sin(t * Math.PI) * .032, s = Math.min(...c.map((t) => Math.abs(t - e))), l = s < D * 1.32 ? (1 - s / (D * 1.32)) ** 2 * .024 * Math.sin(t * Math.PI * .85) : 0, u = t < .24 ? ((.24 - t) / .24) ** 2 * .042 : 0, d = t > .76 ? ((t - .76) / .24) ** 2 * .022 : 0, f = a * (.952 + .07 * t - .022 * t * t) + o + l - u - d;
		return [
			e,
			Q(r, i, t),
			n * f
		];
	}, de = (e, t, n) => {
		let [, r, i, a] = V(e), o = a - .022, s = t * Math.PI / 2;
		return [
			e,
			Q(r, i, Math.sin(s) ** .85),
			n * o * Math.cos(s)
		];
	}, fe = (e) => {
		let t = Math.min(...c.map((t) => Math.abs(t - e)));
		if (t >= D) return 0;
		let [n, r] = V(e), i = E * 2 + .075;
		return Math.min(.88, (i - n) * Math.sqrt(1 - (t / D) ** 2) / (r - n));
	};
	function pe(t, n, r, i, a, o, s, c, l, u, d = "body", f = e) {
		let p = [
			[n, i],
			[r, a],
			[r, o],
			[n, s]
		], m = p.map(([e, n]) => {
			let r = Ct(St(t(e - .003, n, c), t(e + .003, n, c)), St(t(e, Math.max(0, n - .004), c), t(e, Math.min(1, n + .004), c)));
			return xt([
				c * r[0],
				c * r[1],
				c * r[2]
			]);
		});
		f(p.map(([e, n]) => t(e, n, c)), m[0], l, u, m, d);
	}
	let me = c.map((e) => Array.from({ length: 13 }, (t, n) => e - D * Math.cos(n * Math.PI / 12))), he = o[0][0], ge = o.at(-1)[0], _e = wt([
		...o.map((e) => e[0]),
		...Array.from({ length: 19 }, (e, t) => Q(he, ge, (t + 1) / 20)),
		...me.flat(),
		...B.flat(),
		...ae.flat(),
		p,
		g,
		m
	]), ve = -1.25 * S, ye = 1.02 * S, be = [.578 + T, .608 + T], xe = [.775 + T, .803 + T], U = [.705 + T, .733 + T];
	for (let t of [-1, 1]) {
		let n = N(e, 2), o = (e, r, [i, a], o, s, c, l, u = 1) => {
			n.add(u)([
				[
					e,
					i,
					0
				],
				[
					r,
					i + o,
					0
				],
				[
					r,
					i + o + s,
					0
				],
				[
					e,
					a,
					0
				]
			], [
				0,
				0,
				t
			], c, l);
		}, s = ge - .44 * S, b = he + .39 * S;
		o(ge, s, [be[0] - .018, be[1] + .047], .151, .018, $, "trim", 0), o(ge, s, be, .142, .007, r, i(t)), o(he, b, xe, .071, .007, "#b81d2a", "rearPosition"), o(he, he + .25 * S, U, .05, .006, r, i(t));
		for (let r = 1; r < _e.length; r++) {
			let i = _e[r - 1], a = _e[r], o = (i + a) * .5, s = fe(i), u = fe(a), d = B.some(([e, t]) => e < o && o < t), b = ae.some(([e, t]) => e < o && o < t), x = oe(o, t), S = o > c[0] + D && o < c[1] - D;
			for (let r = 1; r < R.length; r++) {
				let [c, p] = [R[r - 1], R[r]], m = r === 1 || v === "suv" && r === 2, h = r === 2 && S && v !== "suv", g = d && r >= 3 && r < R.length - 1, _ = b && r === 7, C = r <= 2 ? "body" : x, w = y === "police" && r >= 4 && r <= 6 && o > ve && o < ye, T = y === "taxi" && r === 5 && o > l && o < f, E = m ? $ : h ? ie : _ ? "#7a848a" : g ? "#59626a" : w ? "#1f5b99" : T ? "#26282b" : F, D = m ? "trim" : h ? L : _ ? "alloy" : w || T ? "paint" : void 0;
				if (pe(H, i, a, Q(s, 1, c), Q(u, 1, c), Q(u, 1, p), Q(s, 1, p), t, E, D, C, n.skin), C !== "body" && r >= 3) {
					let n = H(i, Q(s, 1, c), t), r = H(a, Q(u, 1, c), t), o = H(a, Q(u, 1, p), t), l = H(i, Q(s, 1, p), t), d = (e) => [
						e[0],
						e[1],
						e[2] - t * .055
					];
					e([
						d(n),
						d(l),
						d(o),
						d(r)
					], [
						0,
						0,
						-t
					], Pt, "trim", void 0, C);
				}
			}
			if (!(o > p && o < m)) for (let n = 1; n < z.length; n++) {
				let r = z[n - 1], s = z[n], c = de(o, (r + s) * .5, t), l = Math.abs(c[2]), u = I && o >= h && o <= g && l <= _;
				if (pe(de, i, a, r, r, s, s, t, F, void 0, u ? "trunk" : "body"), u) {
					let n = de(i, r, t), o = de(a, r, t), c = de(a, s, t), l = de(i, s, t), u = (e) => [
						e[0],
						e[1] - .028,
						e[2]
					];
					e([
						u(n),
						u(l),
						u(c),
						u(o)
					], [
						0,
						-1,
						0
					], Pt, "trim", void 0, "trunk");
				}
			}
			let w = H(i, s, t), T = H(a, u, t);
			if (c.some((e) => Math.abs(o - e) < D)) {
				let n = (e) => [
					e[0],
					e[1] + .015,
					e[2] - t * .038
				], r = n(w), i = n(T);
				e([
					w,
					T,
					i,
					r
				], [
					0,
					-1,
					t
				], $, "trim", void 0, "body"), e([
					r,
					i,
					[
						i[0],
						i[1] + .014,
						t * .52 * C
					],
					[
						r[0],
						r[1] + .014,
						t * .52 * C
					]
				], [
					0,
					-1,
					0
				], Rt, "rubber", void 0, "body");
			} else e([
				w,
				T,
				[
					a,
					T[1],
					0
				],
				[
					i,
					w[1],
					0
				]
			], [
				0,
				-1,
				0
			], Nt, "trim", void 0, "body");
		}
		for (let n of c) a((t, n, r, i, a) => e(t, n, r, i, a, "body"), {
			x: n,
			side: t,
			trackZ: .895 * C,
			radius: E,
			width: v === "suv" ? .255 : .235,
			segments: 28,
			spokes: O
		}, n > 0);
		if (y === "police") {
			let n = (d + f) / 2;
			ee(e, "POLICE", {
				width: (f - d) * .88,
				height: 1,
				color: "#fffdf3",
				outward: [
					0,
					0,
					t
				],
				part: t < 0 ? "doorFL" : "doorFR",
				point: (e, r) => {
					let i = n + t * e, a = H(i, Q(fe(i), 1, .43 + r * .32), t);
					return a[2] += t * .014, a;
				}
			});
		}
		let w = x ? [[
			d,
			f,
			t < 0 ? "doorFL" : "doorFR"
		]] : [[
			d,
			f,
			t < 0 ? "doorFL" : "doorFR"
		], [
			l,
			u,
			t < 0 ? "doorRL" : "doorRR"
		]];
		for (let [n, r, i] of w) for (let [a, o] of [[n, -1], [r, 1]]) {
			let n = H(a, Q(fe(a), 1, R[2]), t), r = H(a, 1, t), s = [
				n[0],
				n[1],
				n[2] - t * .055
			];
			e([
				n,
				r,
				[
					r[0],
					r[1],
					r[2] - t * .055
				],
				s
			], [
				o,
				0,
				0
			], Pt, "trim", void 0, i);
		}
		n.draw();
	}
	let Se = "#3d444d", Ce = "#262c33";
	t([
		0,
		.225 + w,
		0
	], [
		4.38 * S,
		.065,
		1.06 * C
	], Nt, "trim", "body"), t([
		-.1 * S,
		.33 + T,
		0
	], [
		2.25 * S,
		.06,
		1.54 * C
	], Pt, "trim", "body"), t([
		-.12 * S,
		.48 + T,
		0
	], [
		1.78 * S,
		.24,
		.26
	], Ce, "trim", "body"), t([
		.74 * S,
		.8 + T,
		0
	], [
		.5 * S,
		.26,
		1.56 * C
	], Ce, "trim", "body"), t([
		.52 * S,
		.94 + T,
		0
	], [
		.05,
		.16,
		.32
	], "#2b4252", "alloy", "body"), t([
		.54 * S,
		.9 + T,
		-.39 * C
	], [
		.05,
		.31,
		.31
	], "#444c56", "trim", "body"), t([
		.56 * S,
		.9 + T,
		-.39 * C
	], [
		.06,
		.11,
		.11
	], "#7b848c", "alloy", "body");
	for (let e of [-1, 1]) t([
		.06 * S,
		.5 + T,
		e * .39 * C
	], [
		.5,
		.14,
		.48
	], Ft, "trim", "body"), t([
		-.17 * S,
		.82 + T,
		e * .39 * C
	], [
		.15,
		.56,
		.46
	], Se, "trim", "body"), t([
		-.2 * S,
		1.16 + T,
		e * .39 * C
	], [
		.11,
		.18,
		.24
	], Se, "trim", "body");
	t([
		-.76 * S,
		.52 + T,
		0
	], [
		.48,
		.16,
		1.46 * C
	], Ft, "trim", "body"), t([
		-1.02 * S,
		.84 + T,
		0
	], [
		.16,
		.56,
		1.46 * C
	], Se, "trim", "body");
	for (let e of [
		-.46,
		0,
		.46
	]) t([
		-1.05 * S,
		1.15 + T,
		e * C
	], [
		.1,
		.15,
		.22
	], Se, "trim", "body");
	t([
		-1.92 * S,
		.46 + T,
		0
	], [
		.56 * S,
		.06,
		1.24 * C
	], Pt, "trim", "body"), t([
		-1.62 * S,
		.68 + T,
		0
	], [
		.08,
		.42,
		1.26 * C
	], Pt, "trim", "body");
	for (let e of [-1, 1]) t([
		-1.92 * S,
		.62 + T,
		e * .6 * C
	], [
		.54 * S,
		.32,
		.06
	], Pt, "trim", "body");
	function we(n, a) {
		let o = N(e), s = [...R.map((e) => H(n, e, 1)), ...z.slice(1).map((e) => de(n, e, 1))], c = (e) => {
			let t = s.findIndex((t) => t[1] >= e);
			if (t <= 0) return s[t === 0 ? 0 : s.length - 1][2];
			let n = s[t - 1], r = s[t];
			return Q(n[2], r[2], (e - n[1]) / (r[1] - n[1]));
		}, l = a > 0, [u, d] = V(n), f = (u + d) * .5, p = T, m = (e, t) => {
			let r = Math.max(.2, c(e)), i = Math.min(1, Math.abs(t) / r), o = Math.max(0, Math.min(1, (d - e) / .14));
			return n + (l ? .088 : .056) * o * a * (1 - i * i);
		}, h = (e) => {
			let t = Math.max(.25, c(e[1])), n = e[2] / t * .42, r = (e[1] - f) / Math.max(.18, d - u) * .34;
			return xt([
				a * .9,
				r,
				n
			]);
		}, g = wt([...s.map((e) => e[1]), ...l ? [
			u,
			.33 + p,
			.4 + p,
			.52 + p,
			.62 + p,
			d
		] : [
			u,
			.35 + p,
			.45 + p,
			.58 + p,
			.72 + p,
			.81 + p,
			d
		]]), _ = [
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
		for (let e = 1; e < g.length; e++) {
			let t = g[e - 1], n = g[e], r = (t + n) * .5 < (l ? .335 : .445) + p;
			for (let e = 1; e < _.length; e++) {
				let i = _[e - 1], s = _[e], l = [
					[
						m(t, c(t) * i),
						t,
						c(t) * i
					],
					[
						m(t, c(t) * s),
						t,
						c(t) * s
					],
					[
						m(n, c(n) * s),
						n,
						c(n) * s
					],
					[
						m(n, c(n) * i),
						n,
						c(n) * i
					]
				];
				o.skin(l, [
					a,
					0,
					0
				], r ? $ : F, r ? "trim" : void 0, l.map(h), "body");
			}
		}
		let v = (e, t, n, r, i, s, c) => {
			o.add(i)([
				[
					0,
					e,
					n(e)
				],
				[
					0,
					e,
					r(e)
				],
				[
					0,
					t,
					r(t)
				],
				[
					0,
					t,
					n(t)
				]
			], [
				a,
				0,
				0
			], s, c);
		};
		if (l) {
			let e = (e) => Q(.36, .5, (e - (.365 + p)) / .275) * C * re;
			v(.37 + p, .635 + p, (t) => -e(t), (t) => e(t), .012, $, "trim");
			for (let t = 0; t < 5; t++) {
				let n = Q(.405 + p, .595 + p, t / 4), r = e(n) - .03;
				v(n - .006, n + .006, () => -r, () => r, .016, "#2c333b", "alloy");
			}
			v(.36 + p, .378 + p, () => -.37 * C * re, () => .37 * C * re, .018, ie, L);
			for (let t of [-1, 1]) v(.372 + p, .615 + p, (n) => t * (e(n) - .022), (n) => t * (e(n) + .014), .019, ie, L), v(.365 + p, .59 + p, (n) => t * (e(n) + .014), (n) => t * Math.min(c(n) - .04, e(n) + .135), .013, $, "trim"), v(.31 + p, .52 + p, () => t * .65 * C, () => t * .68 * C, .012, $, "trim"), v(.285 + p, .305 + p, () => t * .39 * C, () => t * .68 * C, .016, ie, L);
			v(.305 + p, .355 + p, () => -.22, () => .22, .02, "#dfe2e0", "trim"), y === "police" && (v(.47 + p, .508 + p, () => -.36 * C, () => -.17 * C, .031, "#246be1", "warningBlueA"), v(.47 + p, .508 + p, () => .17 * C, () => .36 * C, .031, "#d82d39", "warningRedB"));
			for (let e of [-1, 1]) v(.575 + p, .695 + p, () => e * .39 * C, () => e * .75 * C, .015, $, "trim"), v(.578 + p, .608 + p, () => e * .38 * C, () => e * .55 * C, .022, "#fffaf0", "headlamp"), v(...be, () => e * .563 * C, (t) => e * c(t), .022, r, i(e)), v(.68 + p, .694 + p, () => e * .42 * C, () => e * .74 * C, .02, "#eef5ff", "headlamp"), v(.616 + p, .672 + p, () => e * .44 * C, () => e * .56 * C, .021, "#ffffff", "headlamp"), v(.616 + p, .672 + p, () => e * .59 * C, () => e * .715 * C, .021, "#ffffff", "headlamp");
		} else {
			if (v(.735 + p, .822 + p, () => -.73 * C, () => .73 * C, .014, $, "trim"), te) v(...xe, (e) => -c(e), (e) => c(e), .02, "#b81d2a", "rearPosition");
			else for (let e of [-1, 1]) v(...xe, () => e * .34 * C, (t) => e * c(t), .02, "#b81d2a", "rearPosition");
			for (let e of [-1, 1]) v(.738 + p, .763 + p, () => e * .46 * C, () => e * .55 * C, .022, "#701824", "brakeLamp"), v(.738 + p, .763 + p, () => e * .575 * C, () => e * .69 * C, .022, "#701824", "brakeLamp"), v(...U, () => e * .53 * C, (t) => e * c(t), .022, r, i(e));
			I && v(.828 + p, .852 + p, () => -.66 * C, () => .66 * C, .022, $, "trim"), v(.56 + p, .665 + p, () => -.23, () => .23, .014, "#1b2026", "trim"), v(.57 + p, .655 + p, () => -.215, () => .215, .018, "#dfe2e0", "trim"), y === "police" && (v(.675 + p, .821 + p, () => -.44 * C, () => .44 * C, .026, "#1f5b99", "plain"), ee(o.add(.033), "POLICE", {
				width: .77 * C,
				height: .108,
				color: "#fffdf3",
				outward: [
					-1,
					0,
					0
				],
				point: (e, t) => [
					0,
					.692 + p + t,
					e
				]
			})), v(.415 + p, .435 + p, () => -.65 * C, () => .65 * C, .018, ie, L);
			for (let e of [-1, 1]) v(.388 + p, .412 + p, () => e * .43 * C, () => e * .63 * C, .018, "#8c202a", "plain");
			for (let e of [
				-.42,
				-.21,
				0,
				.21,
				.42
			]) t([
				m(.32 + p, e * C) - .012,
				.325 + p,
				e * C
			], [
				.04,
				.085,
				.018
			], "#252b32", "trim", "body");
			if (P) for (let e of [-1, 1]) for (let n of [.46, .56]) {
				let r = e * n * C;
				t([
					m(.34 + p, r) - .015,
					.34 + p,
					r
				], [
					.09,
					.052,
					.072
				], zt, "alloy", "body"), t([
					m(.34 + p, r) - .022,
					.34 + p,
					r
				], [
					.09,
					.036,
					.054
				], $, "trim", "body");
			}
		}
		o.draw();
	}
	we(he, -1), we(ge, 1);
	let Te = (e, t) => {
		let [, n, r, i] = V(e);
		return Q(n, r, Math.sqrt(Math.max(0, 1 - Math.min(1, (t / i) ** 2))));
	}, W = (e, t, n) => {
		let [r, i] = ue(e), a = i * (1 - t), o = .032 * (1 - (1 - t) ** 2.2), s = Te(e, i);
		return [
			e,
			Math.max(s + .004, r - .032) + o,
			a * n
		];
	}, G = (e, t, n) => {
		let r = H(e, 1, n), i = W(e, 0, n), a = Math.sin(t * Math.PI) * .026;
		return [
			e,
			Q(r[1], i[1], t),
			Q(r[2], i[2], t) + n * a
		];
	}, Ee = (I ? -1.52 : -1.94) * S, De = .96 * S, Oe = I ? -1.14 * S : g, ke = .34 * S, Ae = [
		p,
		Ee,
		l,
		-.255 * S,
		u,
		d,
		-.205 * S,
		.68 * S,
		.76 * S,
		f,
		De,
		m
	], je = wt([
		...s.map((e) => e[0]),
		...Ae,
		Oe,
		...Array.from({ length: 18 }, (e, t) => Q(p, m, (t + 1) / 19))
	]), Me = [
		0,
		.05,
		.24,
		.44,
		.94,
		1
	], Ne = [
		0,
		.075,
		.16,
		.3,
		.54,
		.78,
		1
	], K = N(e, 1), Pe = Oe - (M ? .083 : .06) * S;
	for (let [e, t, n, r, i] of [[
		.255,
		.039,
		$,
		"trim",
		0
	], [
		.218,
		.021,
		"#701824",
		"brakeLamp",
		1
	]]) {
		let a = e * C, o = t * S;
		K.add(i)([
			[
				Pe - o,
				0,
				-a
			],
			[
				Pe - o,
				0,
				a
			],
			[
				Pe + o,
				0,
				a
			],
			[
				Pe + o,
				0,
				-a
			]
		], [
			0,
			1,
			0
		], n, r);
	}
	for (let n of [-1, 1]) {
		for (let t = 1; t < je.length; t++) {
			let r = je[t - 1], i = je[t], a = (r + i) * .5, o = a < Ee || a > De, s = !x && a > -.255 * S && a < -.205 * S, c = !I && a > -1.04 * S && a < -.94 * S, l = !o && !s && !c ? oe(a, n) : "body";
			for (let t = 1; t < Me.length; t++) {
				let u = Me[t - 1], d = Me[t], f = (u + d) * .5, p = .68 * S, m = !o && a > p && a < De && f > .05 && f < .18 + .32 * ((a - p) / (De - p)) ** .75, h = t === 1 && !o, g = t === Me.length - 1 && !o;
				if (pe(G, r, i, u, u, d, d, n, o || h || g ? F : s || c || m ? $ : It, !o && !s && !c && !h && !g && !m ? "glass" : s || c || m ? "trim" : void 0, l), l !== "body" && (g || h)) {
					let t = G(r, u, n), a = G(i, u, n), o = G(i, d, n), s = G(r, d, n), c = (e) => [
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
					], Pt, "trim", void 0, l);
				}
			}
			for (let e = 1; e < Ne.length; e++) {
				let t = Ne[e - 1], o = Ne[e], s = e === 1, c = a > ke, l = a < Oe, u = !I && a < g ? "trunk" : "body", d = (c || l) && !s;
				pe(W, r, i, t, t, o, o, n, d ? It : F, d ? "glass" : void 0, u, K.skin);
			}
		}
		for (let [t, r] of [[je[0], -1], [je.at(-1), 1]]) {
			let i = r < 0 && !I ? "trunk" : "body";
			for (let a = 1; a < Ne.length; a++) {
				let o = W(t, Ne[a - 1], n), s = W(t, Ne[a], n), c = (e) => [
					t,
					Te(t, Math.abs(e[2])) - .004,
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
				], $, "trim", void 0, i);
			}
			let a = H(t, 1, n), o = W(t, 0, n);
			e([
				a,
				[
					t,
					Te(t, Math.abs(o[2])) - .004,
					o[2]
				],
				o
			], [
				r,
				.3,
				n * .3
			], F, void 0, void 0, i);
		}
		if (!x) {
			let t = [[
				d + .004,
				f - .004,
				n < 0 ? "doorFL" : "doorFR"
			], [
				l + .004,
				u - .004,
				n < 0 ? "doorRL" : "doorRR"
			]];
			for (let [r, i, a] of t) for (let [t, o] of [[r, 1], [i, -1]]) {
				let r = t, i = t + o * .026, s = G(r, .04, n), c = G(i, .04, n), l = G(i, .96, n), u = G(r, .96, n);
				e([
					s,
					c,
					l,
					u
				], [
					0,
					0,
					n
				], $, "trim", void 0, a);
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
				], $, "trim", void 0, a);
			}
		}
		let r = n < 0 ? "doorFL" : "doorFR", i = G(.76 * S, .16, n);
		t([
			i[0],
			i[1],
			i[2] + n * .036
		], [
			.095,
			.042,
			.085
		], $, "trim", r);
		let a = Math.abs(i[2]) + .062, o = i[1] + .025, s = [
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
		for (let t = 1; t < s.length; t++) for (let n = 0; n < 10; n++) {
			let a = (n + 1) % 10, c = s[t - 1], l = s[t], u = Math.sin((n + .5) * Math.PI / 5) < -.15;
			e([
				c[n],
				c[a],
				l[a],
				l[n]
			], [
				c[n][0] - (i[0] - .02),
				c[n][1] - o,
				0
			], u ? $ : F, u ? "trim" : void 0, void 0, r);
		}
		if (e(s[0], [
			0,
			0,
			-n
		], $, "trim", void 0, r), e(s.at(-1), [
			0,
			0,
			n
		], F, void 0, void 0, r), j) {
			let e = ue(-.6 * S)[0] + .02, r = n * (ue(-.6 * S)[1] - .06);
			t([
				-.68 * S,
				e,
				r
			], [
				1.95 * S,
				.032,
				.036
			], ie, L, "body");
		}
	}
	if (K.draw(), M && t([
		g + .025 * S,
		s[2][1] + .018,
		0
	], [
		.17 * S,
		.04,
		s[2][1] > 1.55 ? 1.38 * C : 1.32 * C
	], $, "trim", "trunk"), ne) {
		let e = -2.22 * S, n = 1.035 + T;
		t([
			e,
			n,
			0
		], [
			.22,
			.028,
			1.48 * C
		], $, "trim", "trunk");
		for (let r of [-1, 1]) t([
			e + .02,
			n - .055,
			r * .42 * C
		], [
			.12,
			.1,
			.026
		], $, "trim", "trunk"), t([
			e,
			n - .008,
			r * .74 * C
		], [
			.25,
			.075,
			.02
		], $, "trim", "trunk");
	}
	let q = ue(-.2 * S)[0];
	y === "taxi" ? (t([
		-.15 * S,
		q + .085,
		0
	], [
		.24,
		.14,
		.54
	], "#ffe596", "headlamp", "body"), t([
		-.15 * S,
		q + .015,
		0
	], [
		.28,
		.03,
		.58
	], $, "trim", "body")) : y === "police" && (ee(e, "POLICE", {
		width: 1.15 * C,
		height: .2 * S,
		color: "#174370",
		outward: [
			0,
			1,
			0
		],
		point: (e, t) => {
			let n = 1.97 * S - t, r = -e, i = V(n)[3] - .022, a = Math.acos(Math.min(1, Math.abs(r) / i)) * 2 / Math.PI, o = de(n, a, r < 0 ? -1 : 1);
			return o[1] += .012, o;
		}
	}), t([
		-.18 * S,
		q + .03,
		0
	], [
		.34,
		.05,
		1.08
	], $, "trim", "body"), t([
		-.18 * S,
		q + .095,
		0
	], [
		.26,
		.085,
		.24
	], "#d4dde4", "alloy", "body"), t([
		-.18 * S,
		q + .095,
		-.34
	], [
		.28,
		.09,
		.36
	], "#246be1", "warningBlueA", "body"), t([
		-.18 * S,
		q + .095,
		.34
	], [
		.28,
		.09,
		.36
	], "#e02a36", "warningRedB", "body"));
}
function Vt(e, t, n, r) {
	let { partSpecs: i } = Mt(e), a = e.paint, o = () => ({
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
		details: o(),
		paint: o(),
		glass: o()
	});
	let u = (e) => e === a ? "paint" : e === It || e === Lt ? "glass" : "trim";
	function d(e, t, n, r, i) {
		e.positions.push(t[0], t[1], t[2]), e.normals.push(n[0], n[1], n[2]), e.uvs.push(i, .5), e.colors.push(r[0], r[1], r[2], 1);
	}
	function f(e, t, n) {
		let r = l.get(e) ?? l.get("body");
		return n === "glass" ? {
			mesh: r.glass,
			layer: "details"
		} : t === a ? {
			mesh: r.paint,
			layer: "paint"
		} : {
			mesh: r.details,
			layer: "details"
		};
	}
	return Bt((e, n, r, i = u(r), a, o = "body") => {
		let [l, p, m] = e, h = p.map((e, t) => e - l[t]), g = m.map((e, t) => e - l[t]), _ = [
			h[1] * g[2] - h[2] * g[1],
			h[2] * g[0] - h[0] * g[2],
			h[0] * g[1] - h[1] * g[0]
		], v = Math.hypot(..._);
		if (v < 1e-7) return;
		let y = _.reduce((e, t, r) => e + t * n[r], 0) < 0, { mesh: b, layer: x } = f(o, r, i), S = c.get(o) ?? [
			0,
			0,
			0
		], C = b.positions.length / 3, w = x === "paint" ? [
			1,
			1,
			1
		] : t(r), T = s(i), E = _.map((e) => e / v * (y ? -1 : 1));
		e.forEach((e, t) => {
			let n = [
				e[0] - S[0],
				e[1] - S[1],
				e[2] - S[2]
			];
			d(b, n, a?.[t] ?? E, w, T);
		});
		for (let t = 1; t < e.length - 1; t++) b.indices.push(C, C + t + +!!y, C + t + +!y);
	}, (e, r, i, a = u(i), o = "body") => {
		let { mesh: l, layer: p } = f(o, i, a), m = c.get(o) ?? [
			0,
			0,
			0
		], h = l.positions.length / 3, g = p === "paint" ? [
			1,
			1,
			1
		] : t(i), _ = s(a);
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
function Ht(e, t, n, r) {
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
function Ut(e) {
	return e.filter((t, n) => {
		let r = e[(n + e.length - 1) % e.length], i = e[(n + 1) % e.length], [a, o, s] = t.map((e, t) => e - r[t]), [c, l, u] = i.map((e, n) => e - t[n]);
		return Math.hypot(o * u - s * l, s * c - a * u, a * l - o * c) > 1e-10;
	});
}
function Wt(e, t, n, r, i, a, o = "plain") {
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
		let s = h[a - 1], c = h[a], d = (s + c) * .5, f = Ht(Ht(t, 1, s, 1), 1, c, -1), g = p.filter((e) => e.bottom < d && e.top > d), _ = m(l, u, g.flatMap((e) => [e.left, e.right]));
		for (let t = 1; t < _.length; t++) {
			let a = _[t - 1], s = _[t], c = (a + s) * .5, l = g.find((e) => e.left < c && e.right > c), u = Ut(Ht(Ht(f, i, a, 1), i, s, -1));
			u.length >= 3 && e(u, n, l?.color ?? r, l ? l.finish ?? "glass" : o);
		}
	}
}
//#endregion
//#region src/vehicles/cityVehicleModel.ts
var Gt = {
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
	tanker: "#713d36",
	islandPlane: "#347880",
	airliner: "#1e4f82"
};
function Kt(e) {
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
var qt = (e) => e <= .04045 ? e / 12.92 : ((e + .055) / 1.055) ** 2.4, Jt = (e) => [
	qt(parseInt(e.slice(1, 3), 16) / 255),
	qt(parseInt(e.slice(3, 5), 16) / 255),
	qt(parseInt(e.slice(5, 7), 16) / 255)
];
function Yt() {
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
function Xt(e, t = "all", n = 1) {
	let r = {
		positions: [],
		normals: [],
		uvs: [],
		colors: [],
		indices: [],
		skipTangentGeneration: !0
	}, i = Yt(), a = rt(e), o = a ? it(e, n) : void 0, c = a ? o.paint : e === "van" ? V(e, n) : Gt[e], l = "#314a56", u = "#262e32", d = (e) => t === "all" || t === "paint" == (e === c), f = (e) => e === c ? "paint" : e === l ? "glass" : "trim";
	function p(e, t, n, i) {
		r.positions.push(...e), r.normals.push(...t), r.uvs.push(i, .5), r.colors.push(...n, 1);
	}
	function m(e, n, i, a = f(i), o) {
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
		] : Jt(i), x = s(a), S = g.map((e) => e / _ * (v ? -1 : 1));
		e.forEach((e, t) => p(e, o?.[t] ?? S, b, x));
		for (let t = 1; t < e.length - 1; t++) r.indices.push(y, y + t + +!!v, y + t + +!v);
	}
	function h(e, n, a, o = f(a)) {
		if (!d(a)) return;
		let c = r.positions.length / 3, l = t === "paint" ? [
			1,
			1,
			1
		] : Jt(a), u = s(o);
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
	let b = Kt(e);
	if (b) return Bt(m, h, jt(b.family, n, b.livery, c)), r;
	if (o) return o.emit(m, h, c), r;
	if (e === "van") return pe(m, h, c), r;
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
		], c, "paint", [], !1, (e, t, n, r) => n === 1 || n === 5 ? (Wt(m, e, t, c, 0, [{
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
		}], "paint"), !0) : n === 3 && r === 3 && (Wt(m, e, t, c, 2, [{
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
		], e, "paint", [], !1, (t, r, a, o) => a === 1 || a === 5 ? (Wt(m, t, r, e, 0, n[a === 1 ? 0 : 1], "paint"), !0) : a === -1 && (Wt(m, t, r, e, 2, o === 0 ? [{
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
	}, te = {
		x: .4,
		bottom: .87,
		top: k,
		half: C - .2,
		bevel: .052
	};
	_([
		ee,
		A,
		te,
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
		...te,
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
function Zt(e, t = 1, n) {
	let r = Kt(e);
	if (r) {
		let e = jt(r.family, t, r.livery);
		return {
			model: Vt(e, Jt, Yt(), n),
			defaultPaint: e.paint
		};
	}
	if (rt(e)) {
		let { emit: r, paint: i, parts: a } = it(e, t);
		return d(i, a, r, Jt, Yt(), n);
	}
	return e === "bus" || e === "tractor" || e === "trailer" || e === "van" ? me(e, t, Jt, Yt(), n) : e === "bayBoat" || e === "touristShip" || e === "cargoShip" || e === "tanker" ? Ne(e, t, Jt, Yt()) : e === "islandPlane" ? bt(t, Jt, Yt()) : e === "airliner" ? _t(t, Jt, Yt()) : null;
}
//#endregion
//#region src/vehicles/types.ts
var Qt = [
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
		kind: "tanker",
		brand: "Nordmare",
		modelCode: "T-840",
		category: "Maritime",
		label: "Nordmare T-840 · Coastal Tanker",
		paintable: !0,
		defaultPaint: "#713d36",
		inspectDistance: 112,
		inspectHeight: 8,
		fleetOffset: [0, 0]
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
], $t = [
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
], en = "1.4.0";
function tn(e) {
	return e ? Qt.filter((t) => !(e.category && t.category !== e.category || e.brand && t.brand.toLowerCase() !== e.brand.toLowerCase() || e.kind && t.kind !== e.kind)) : Qt;
}
function nn(e) {
	return Qt.find((t) => t.kind === e) ?? Qt[0];
}
function rn(e) {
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
function an(e, t) {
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
function on() {
	let e = /* @__PURE__ */ new Map(), t = {
		positions: [],
		normals: [],
		indices: []
	};
	function n(e, n) {
		let { model: r } = d("", [], (t) => {
			let r = (n, r, i, a, o) => {
				t(n.map(([t, n, r]) => [
					t,
					n - e.radius,
					r
				]), r, i, a, o);
			};
			n ? S(r, e) : x(r, e, !1);
		}, Jt, t);
		return rn(r.body.details);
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
			}, e.set(f, m)), i ? m.caliper ??= n(p, !0) : S(t, r), m.mounts.push({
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
var sn = 96, cn = /* @__PURE__ */ new Map();
function ln(e, t = 1, n) {
	let r = n?.mode ?? "traffic", i = `${e}:${t}:${r}:${Number(!!n?.animateWheels)}`, a = cn.get(i);
	if (a) return cn.delete(i), cn.set(i, a), a;
	let o = nn(e), s = n?.animateWheels ? on() : void 0, c = Zt(e, t, s?.emit), l;
	if (c) {
		let { model: n, defaultPaint: i } = c;
		if (r === "traffic" && n.parts.length > 0) {
			let a = an(n.body.details, n.parts.map((e) => ({
				mesh: e.details,
				pivot: e.pivot
			}))), s = an(n.body.paint, n.parts.map((e) => ({
				mesh: e.paint,
				pivot: e.pivot
			}))), c = an(n.body.glass, n.parts.map((e) => ({
				mesh: e.glass,
				pivot: e.pivot
			}))), u = rn(a), d = rn(s), f = rn(c);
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
			let a = rn(n.body.details), s = rn(n.body.paint), c = rn(n.body.glass), u = a.triangleCount + (s?.triangleCount ?? 0) + (c?.triangleCount ?? 0), d = a.vertexCount + (s?.vertexCount ?? 0) + (c?.vertexCount ?? 0), f = n.parts.map((e) => {
				let t = rn(e.details), n = rn(e.paint), r = rn(e.glass);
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
		let n = rn(Xt(e, o.paintable ? "details" : "all")), i = o.paintable ? rn(Xt(e, "paint")) : null;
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
	if (cn.size >= sn) {
		let e = cn.keys().next().value;
		e !== void 0 && cn.delete(e);
	}
	return cn.set(i, l), l;
}
function un() {
	cn.clear();
}
function dn() {
	return {
		entries: cn.size,
		maxEntries: sn
	};
}
function fn(e, t = 0, n = 1, r = /* @__PURE__ */ new Float32Array(16)) {
	let i = Math.cos(t) * n, a = Math.sin(t) * n;
	return r[0] = i, r[1] = 0, r[2] = -a, r[3] = 0, r[4] = 0, r[5] = n, r[6] = 0, r[7] = 0, r[8] = a, r[9] = 0, r[10] = i, r[11] = 0, r[12] = e[0], r[13] = e[1], r[14] = e[2], r[15] = 1, r;
}
function pn(e, t) {
	let n = t?.defaultMaxInstances ?? 64, r = t?.castShadows ?? !0, i = c(e.getEngine().getDevice()), a = /* @__PURE__ */ new Map(), o = /* @__PURE__ */ new Map(), s = /* @__PURE__ */ new Map(), l = 1, u = !1;
	async function d(t, s, c = n) {
		let l = `${t}:${s}`, d = a.get(l);
		if (d) return d;
		let f = o.get(l);
		if (f) return f;
		let p = (async () => {
			let n = ln(t, s, { mode: "traffic" }), d = await e.add.instancedMesh(n.body.details, c, 0).name(`fleet/${t}/${s}/details`).castShadows(r).build();
			d.setColor(1, 1, 1, 1), d.setInstanceCount(0), i.apply(d, !0, !0);
			let f = null;
			n.body.paint && (f = await e.add.instancedMesh(n.body.paint, c, 0).name(`fleet/${t}/${s}/paint`).castShadows(r).build(), f.setColor(1, 1, 1, 1), f.setInstanceCount(0), i.apply(f, !1, !1));
			let p = null;
			n.body.glass && (p = await e.add.instancedMesh(n.body.glass, c, 0).name(`fleet/${t}/${s}/glass`).castShadows(!1).build(), p.setColor(1, 1, 1, 1), p.setInstanceCount(0), i.apply(p, !1, !0)), i.setLights(u);
			let m = {
				key: l,
				kind: t,
				seed: s,
				maxInstances: c,
				defaultPaint: n.defaultPaint,
				details: d,
				paint: f,
				glass: p,
				ids: [],
				matrices: [],
				paints: []
			};
			return a.set(l, m), o.delete(l), m;
		})();
		return o.set(l, p), p;
	}
	return {
		async preload(e) {
			await Promise.all(e.map((e) => d(e.kind, e.seed ?? 1, e.maxInstances ?? n)));
		},
		async spawn(e) {
			let t = e.seed ?? 1, n = await d(e.kind, t);
			if (n.ids.length >= n.maxInstances) throw Error(`VehicleFleet batch "${n.key}" is full (maxInstances=${n.maxInstances})`);
			let r = l++, i = n.ids.length, a = e.matrix ? new Float32Array(e.matrix) : fn(e.position ?? [
				0,
				0,
				0
			], e.yaw ?? 0, e.scale ?? 1), o = Jt(e.paint ?? n.defaultPaint);
			return n.ids.push(r), n.matrices.push(a), n.paints.push(o), n.details.setInstanceMatrix(i, a), n.details.setInstanceColor(i, 1, 1, 1, 1), n.details.setInstanceCount(n.ids.length), n.paint && (n.paint.setInstanceMatrix(i, a), n.paint.setInstanceColor(i, o[0], o[1], o[2], 1), n.paint.setInstanceCount(n.ids.length)), n.glass && (n.glass.setInstanceMatrix(i, a), n.glass.setInstanceColor(i, .09, .14, .19, 1), n.glass.setInstanceCount(n.ids.length)), s.set(r, {
				batch: n,
				slot: i
			}), {
				id: r,
				kind: e.kind,
				seed: t
			};
		},
		setPose(e, t) {
			let n = s.get(e.id);
			if (!n) return;
			let { batch: r, slot: i } = n, a = r.matrices[i];
			t instanceof Float32Array ? a.set(t) : fn(t.position, t.yaw ?? 0, t.scale ?? 1, a), r.details.setInstanceMatrix(i, a), r.paint?.setInstanceMatrix(i, a), r.glass?.setInstanceMatrix(i, a);
		},
		setPaint(e, t) {
			let n = s.get(e.id);
			if (!n) return;
			let { batch: r, slot: i } = n, a = Jt(t);
			r.paints[i] = a, r.paint?.setInstanceColor(i, a[0], a[1], a[2], 1);
		},
		despawn(e) {
			let t = s.get(e.id);
			if (!t) return;
			let { batch: n, slot: r } = t, i = n.ids.length - 1;
			if (r !== i) {
				let e = n.ids[i], t = n.matrices[i], a = n.paints[i];
				n.ids[r] = e, n.matrices[r] = t, n.paints[r] = a, n.details.setInstanceMatrix(r, t), n.details.setInstanceColor(r, 1, 1, 1, 1), n.paint && (n.paint.setInstanceMatrix(r, t), n.paint.setInstanceColor(r, a[0], a[1], a[2], 1)), n.glass && (n.glass.setInstanceMatrix(r, t), n.glass.setInstanceColor(r, .09, .14, .19, 1)), s.set(e, {
					batch: n,
					slot: r
				});
			}
			n.ids.pop(), n.matrices.pop(), n.paints.pop();
			let a = n.ids.length;
			n.details.setInstanceCount(a), n.paint?.setInstanceCount(a), n.glass?.setInstanceCount(a), s.delete(e.id);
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
				activeVehicles: s.size,
				batches: a.size,
				drawCalls: e
			};
		},
		destroy() {
			for (let e of a.values()) e.details.destroy(), e.paint?.destroy(), e.glass?.destroy();
			a.clear(), s.clear(), i.destroy();
		}
	};
}
//#endregion
export { en as API_VERSION, $t as PAINT_SWATCHES, Qt as VEHICLE_CATALOG, un as clearAssetCache, fn as composeVehicleMatrix, pn as createVehicleFleet, c as createVehicleMaterials, dn as getAssetCacheStats, re as getEmergencyLightPhase, ln as getVehicleAsset, nn as getVehicleSpec, tn as listVehicles, Jt as rgb, qt as srgbToLinear, s as vehicleFinishUv };
