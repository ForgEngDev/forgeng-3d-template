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
	dayLamp: 14,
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
	l[n.dayLamp] = l[n.headlamp], l[n.brakeLamp] = l[n.tailLamp], l[n.turnSignalLeft] = l[n.headlamp], l[n.turnSignalRight] = l[n.headlamp];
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
		if (E(n.headlamp, 255, 246, 224, r / a), E(n.dayLamp, 223, 243, 255, (y ? 1.55 : .85) / a), E(n.tailLamp, 255, 36, 44, r / a), E(n.rearPosition, 255, 4, 9, e / a), E(n.brakeLamp, 255, 8, 12, t / a), E(n.turnSignalLeft, 255, 62, 4, x ? i / a : 0), E(n.turnSignalRight, 255, 62, 4, S ? i / a : 0), E(n.warningBlueA, 25, 117, 255, +(C === "a")), E(n.warningBlueB, 25, 117, 255, +(C === "b")), E(n.warningRedB, 255, 19, 28, +(C === "b")), s(p, f), a !== w) {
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
var ae = {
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
}, R = "#161a20", z = "#242a31", oe = "#20252b", se = "#2f4e68", ce = "#1d2c36", le = "#c6ced2", ue = "#e6e5dc";
function B(e, t) {
	let n = ae[e];
	return t === 1 ? n[0] : n[Math.floor(L(t, e.charCodeAt(0) * 31) * n.length)];
}
function de(e) {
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
function V(e, t, n, a, o) {
	let s = .42, c = 1.48, l = L(a, 11) > .5 ? "#e9b64b" : le;
	t([
		0,
		.47,
		0
	], [
		10.6,
		.12,
		2.38
	], oe, "trim", "body");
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
		], se, "trim", "body"), t([
			n - .19,
			1.1,
			r * .8
		], [
			.1,
			.58,
			.72
		], se, "trim", "body"));
	}
	t([
		4.72,
		1.1,
		-.58
	], [
		.55,
		.46,
		1.05
	], z, "trim", "body"), t([
		4.22,
		1.1,
		-.62
	], [
		.12,
		.58,
		.48
	], se, "trim", "body"), t([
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
	], ue, "plain", "body"), t([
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
	], z, "trim", "body");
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
				], ce, "glass", void 0, t);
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
				], R, "trim");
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
			], R, "trim", void 0, "body");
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
			], ue, "plain", void 0, "body"), e([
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
			], oe, "trim", void 0, "body");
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
			v(o, o + .035, R, "trim"), v(o + .035, f - .035, ce, "glass"), v(f - .035, f, R, "trim");
		}
		t([
			0,
			2.96,
			i - r * .025
		], [
			10.52,
			.18,
			.06
		], ue, "plain", "body");
		for (let n of u) t([
			n,
			1.1,
			i - r * .02
		], [
			1.18,
			.08,
			.06
		], R, "trim", "body"), o((t, n, r, i, a) => e(t, n, r, i, a, "body"), {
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
		], R, "trim", "body"), t([
			5.46,
			2.08,
			r * 1.48
		], [
			.16,
			.36,
			.11
		], R, "trim", "body");
	}
	t([
		5.36,
		.63,
		0
	], [
		.22,
		.34,
		2.44
	], R, "trim", "body");
	let d = P(e, [
		5.36,
		1.06,
		0
	], [
		.22,
		.52,
		2.46
	], 0, 1, n, "paint");
	d.rect(.82, .94, -.675, .675, R, "trim");
	for (let e of [-1, 1]) d.rect(.86, 1.02, e * .68, e * 1.12, R, "trim"), d.rect(.88, .96, e * .71, e * 1.09, "#f8f4e8", "headlamp", 1), d.rect(.97, 1.007, e * .876, e * 1.079, r, i(e), 1);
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
	], ce, "glass", void 0, "body");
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
	], R, "trim");
	let f = P(e, [
		5.26,
		2.84,
		0
	], [
		.18,
		.34,
		2.34
	], 0, 1, R, "trim");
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
	], R, "trim", "body");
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
	], ue, "plain", "body");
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
	], ce, "glass");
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
	g(.225, .027, R, "trim", 0), g(.19, .016, "#701824", "brakeLamp", 1), h.draw();
	for (let e of [-1, 1]) m.rect(.92, 1.6, e * .94, e * 1.16, R, "trim"), m.rect(.995, 1.205, e * .99, e * 1.11, "#b81d2a", "rearPosition", 1), m.rect(1.256, 1.515, e * .99, e * 1.11, "#701824", "brakeLamp", 1), m.rect(1.21, 1.248, e * .99, e * 1.11, r, i(e), 1);
	m.draw();
}
function H(e, t, n, a, o) {
	let s = L(a, 23) > .4 ? le : "#475058";
	t([
		-.25,
		.82,
		0
	], [
		6.4,
		.34,
		1.48
	], z, "trim", "body"), t([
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
	], R, "trim", "body");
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
	], R, "trim", "body"), t([
		.2,
		.88,
		e * .9
	], [
		.08,
		.58,
		.7
	], R, "trim", "body");
	t([
		1.35,
		1.56,
		0
	], [
		2.4,
		.12,
		2.2
	], oe, "trim", "body"), t([
		2.35,
		2.02,
		0
	], [
		.62,
		.44,
		2.15
	], z, "trim", "body"), t([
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
	], se, "trim", "body"), t([
		1.22,
		2.42,
		e * .58
	], [
		.14,
		.66,
		.48
	], se, "trim", "body");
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
		], R, "trim", "body"), t([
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
		s.rect(1.37, 1.59, 2.0725, 2.1275, R, "trim"), s.draw(), t([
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
		], R, "trim", a), t([
			2.655,
			2.8,
			i - r * .04
		], [
			.09,
			.88,
			.08
		], R, "trim", a), e([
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
		], ce, "glass", void 0, a), t([
			2.58,
			2.76,
			r * 1.38
		], [
			.12,
			.06,
			.34
		], R, "trim", a), t([
			2.62,
			2.66,
			r * 1.54
		], [
			.18,
			.56,
			.12
		], R, "trim", a);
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
	c.rect(.67, 1.05, -1.21, 1.21, R, "trim"), c.rect(1.13, 2.31, -.81, .81, R, "trim");
	for (let e = 0; e < 5; e++) {
		let t = 1.24 + e * .22, n = I(.68, .79, e / 4);
		c.rect(t - .0325, t + .0325, -n, n, s, "alloy", 1);
	}
	for (let t of [-1, 1]) {
		c.rect(.89, 1.11, t * .72, t * 1.16, R, "trim", 1), c.rect(.925, 1.035, t * .75, t * 1.13, "#f8f4e8", "headlamp", 2), c.rect(1.052, 1.092, t * .879, t * 1.112, r, i(t), 2);
		let n = P(e, [
			-3.42,
			.88,
			t * .84
		], [
			.08,
			.18,
			.36
		], 0, -1, R, "trim");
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
	], ce, "glass", void 0, "body"), t([
		2.92,
		3.36,
		0
	], [
		.32,
		.16,
		2.28
	], R, "trim", "body");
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
	], z, "trim", "body"), t([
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
		], 0, -1, R, "trim");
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
	], le, "alloy", r), t([
		-5.61,
		2.58,
		e * .92
	], [
		.04,
		2.46,
		.04
	], le, "alloy", r);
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
	}, ae = N(e);
	E(L, T, w(0, 1, 5), C, n, "paint", void 0, ae.skin), E(k, T, [0, .072], S, R, "trim"), E(k, T, [.925, 1], S, n, "paint");
	let B = w(.072, .925, 8);
	E(k, [
		-1,
		-.97,
		-.92
	], B, S, n, "paint"), E(k, [
		.92,
		.97,
		1
	], B, S, n, "paint"), E(k, T.slice(2, -2), B, S, ce, "glass"), E(A, T.slice(1, -1), [
		.04,
		.18,
		.27
	], S, z, "trim", void 0, M.add(1));
	let de = (e, t) => A(e * I(.48, .55, t), I(.4, .65, t)), V = w(-1, 1, 8);
	E(de, V, [
		0,
		.5,
		1
	], S, R, "trim", void 0, M.add(2)), E(de, V, [.3, .39], S, le, "alloy", void 0, M.add(3)), E(de, V, [.72, .78], S, le, "alloy", void 0, M.add(3)), E(A, [
		-.175,
		0,
		.175
	], [.105, .24], S, ue, "plain", void 0, M.add(4)), t([
		-.125,
		.46,
		0
	], [
		4.77,
		.14,
		1.42
	], oe, "trim"), t([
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
	], oe, "trim");
	let H = (e) => (t, n) => [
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
	E(H(.095), [-1, 1], fe, C, oe, "trim"), E(H(.165), [-1, 1], fe, S, oe, "trim"), t([
		1.37,
		1.12,
		0
	], [
		.39,
		.19,
		1.74
	], z, "trim"), t([
		1.15,
		1.27,
		-.46
	], [
		.07,
		.31,
		.31
	], R, "trim"), E((e, t) => [
		s - (.112 + .024 * Math.sin(Math.PI * t)) * (1 - .76 * e ** 4),
		I(.43 + .05 * e * e, .62, t),
		.893 * e
	], T, [
		0,
		.25,
		.63,
		1
	], C, z, "trim");
	for (let [e, t, n, r, i] of [[
		.165,
		.022,
		R,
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
		ae.add(i)([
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
		], R, "trim"), F(t, [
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
		], R, "trim"), F(t, [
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
		}), ee(ae.add(), "AMBULANCE", {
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
		], le, "alloy");
		for (let e of [-1.88, -.67]) t([
			e,
			.79,
			-.31
		], [
			.07,
			.29,
			.42
		], le, "alloy");
		t([
			-1.26,
			.944,
			-.31
		], [
			1.96,
			.063,
			.57
		], le, "alloy"), t([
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
		], z, "trim"), t([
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
		], z, "trim");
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
		], oe, "trim");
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
		let ae = (e, t) => j(I(g, I(_, .718, t), e), I(f, p, t)), le = [
			0,
			.055,
			.27,
			.5,
			.73,
			.93,
			1
		], ue = w(.065, .92, 7);
		E(ae, le, [0, .065], T, R, "trim", b), E(ae, le, [.92, 1], T, n, "paint", b), E(ae, [0, .055], ue, T, R, "trim", b), E(ae, [.93, 1], ue, T, R, "trim", b), E(ae, le.slice(1, -1), ue, T, ce, "glass", b), E((e, t) => j(I(I(1.172, h, t), k(l, t)[0], e), I(f, p, t)), [
			0,
			.5,
			1
		], w(0, .999, 9), T, n, "paint");
		let B = s;
		for (let t of y) {
			F(B, t - v, u, d);
			let r = (e, n) => {
				let r = t + v * Math.cos(e), i = u + .36 * Math.sin(e);
				return j(r, I(i, d, n), .015 * Math.sin(Math.PI * n) * Math.sin(e));
			}, i = w(0, Math.PI, 18);
			E(r, i, [
				0,
				.13,
				.22
			], T, R, "trim"), E(r, i, [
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
			}, t > 0), B = t + v;
		}
		F(B, c, u, d), E((e, t) => {
			let n = te(l, e), r = Math.abs(n[2]) - O(n[0], n[1]);
			return j(n[0], I(d, n[1], t), r * t);
		}, w(0, 1, 7), w(0, 1, 6), T, n, "paint");
		let de = (e, t, n, r, i, a, o = 0) => D.add(o)([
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
		de(-1.12, 1.17, .51, .62, z, "trim"), a || de(-2.27, .04, 1.13, 1.155, z, "trim"), t([
			-.09,
			1.18,
			l * .994
		], [
			.13,
			.035,
			.036
		], R, "trim"), t([
			.46,
			1.18,
			l * .994
		], [
			.14,
			.04,
			.039
		], R, "trim", b), t([
			1.03,
			1.33,
			l * 1.018
		], [
			.12,
			.05,
			.14
		], R, "trim", b);
		let V = (e, t) => [
			1.045 + .115 * Math.cos(e) * Math.cos(t),
			1.365 + .076 * Math.sin(t),
			l * (1.113 + .078 * Math.sin(e) * Math.cos(t))
		];
		E(V, w(0, Math.PI, 10), w(-1.55, 1.55, 8), T, R, "trim", b), E(V, w(Math.PI, 2 * Math.PI, 10), w(-1.55, 1.55, 8), [
			0,
			0,
			-l
		], R, "trim", b), t([
			1.08,
			.83,
			l * .48
		], [
			.4,
			.16,
			.45
		], se, "trim"), t([
			.9,
			1.1,
			l * .48
		], [
			.11,
			.52,
			.42
		], se, "trim");
		let H = (e) => (t, n) => {
			let r = I(.7, .75, t) + e, i = I(.84, .92, t) - e, a = l * I(.56 + e, .94 - e, t);
			return A(a, I(r, i, n));
		};
		E(H(0), w(0, 1, 5), [
			0,
			.5,
			1
		], S, R, "trim", void 0, M.add(4));
		let fe = M.add(5);
		E(H(.03), w(0, .66, 4), [
			0,
			.5,
			1
		], S, "#f8f4e8", "headlamp", void 0, fe), E(H(.03), [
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
		], C, R, "trim", void 0, L.add());
		let ge = L.add(1);
		E(he, [0, 1], [0, .45], C, "#b81d2a", "rearPosition", void 0, ge), E(he, [0, 1], [
			.52,
			.76,
			1
		], C, "#701824", "brakeLamp", void 0, ge), E(he, [0, 1], [.46, .51], C, r, i(l), void 0, ge), L.draw();
		let U = (e, t) => [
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
				let r = e[t - 1], i = e[t], a = (e) => .13 * Math.min(.9, Math.max(.1, e)), o = (e, t) => U(e, I(r === 0 ? 0 : r + a(e), i === 1 ? 1 : i + a(e), t)), s = t % 3 == 2 ? me : t % 3 == 0 ? "#d94e39" : n, c = r === 0 || i === 1 ? [
					0,
					.5,
					1
				] : [0, 1];
				E(o, [0, .1], c, C, n, "paint", x), E(o, w(.1, .9, 8), c, C, s, s === n ? "paint" : "plain", x), E(o, [.9, 1], c, C, n, "paint", x);
			}
		} else E(U, w(0, 1, 10), w(0, 1, 12), C, n, "paint", x);
		let _e = (e, t) => {
			let n = U(e, t);
			return n[0] = -2.5229999999999997, n;
		};
		E(_e, w(0, 1, 5), w(0, 1, 7), S, n, "paint", x);
		for (let t of [0, 1]) e([
			U(t, 0),
			U(t, 1),
			_e(t, 1),
			_e(t, 0)
		], [
			0,
			0,
			t === 0 ? -l : l
		], n, "paint", void 0, x);
		for (let t of [0, 1]) e([
			U(0, t),
			U(1, t),
			_e(1, t),
			_e(0, t)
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
		], R, "trim", x), a) {
			E((e, t) => [
				e,
				p + t * ne(e),
				l * O(e, p)
			], re, [
				0,
				.4,
				1
			], T, n, "paint");
			for (let [e, t] of [[-2.46, .18], [.238, 1.145]]) de(e, t, 1.01, 1.13, me, "plain"), de(e, t, 1.13, 1.177, pe, "plain");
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
	M.draw(), j.draw(), ae.draw(), t([
		-2.589,
		.76,
		-.3
	], [
		.024,
		.09,
		.28
	], ue, "plain", "trunk");
}
function me(e, t, n, r, i = b) {
	let a = B(e, t);
	return d(a, de(e), (n, r) => {
		e === "bus" ? V(n, r, a, t, i) : e === "tractor" ? H(n, r, a, t, i) : e === "van" ? pe(n, r, a, !1, i) : fe(n, r, a, t, i);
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
var U = [
	"#205d78",
	"#1e3d59",
	"#a33c34",
	"#2c6b58",
	"#d68c2d"
], _e = [
	"#1e4f73",
	"#247f7e",
	"#9e3636",
	"#29425c",
	"#c9852e"
], ve = [
	"#243d54",
	"#2d4c3e",
	"#4a332d",
	"#2c343d",
	"#1e4b66"
], ye = [
	"#713d36",
	"#344d56",
	"#774237",
	"#354e45"
], be = [
	"#c24034",
	"#2b5e8f",
	"#d68d2e",
	"#2d7357",
	"#6b4c3b",
	"#455869",
	"#b8553b"
], W = "#edece4", xe = "#8f2c28", Se = "#9b744d", Ce = "#6c767d", we = "#171c22", G = "#c8d0d4", Te = "#1d2c36", Ee = "#d9d4c7";
function De(e, t) {
	let n = e === "bayBoat" ? U : e === "touristShip" ? _e : e === "tanker" ? ye : ve;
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
	], W, n, Se, "plain", "paint"), t([
		-4.85,
		.56,
		0
	], [
		.55,
		.14,
		2.35
	], W, "plain");
	for (let e of [-1, 1]) t([
		-5.1,
		.92,
		e * .48
	], [
		.52,
		.72,
		.34
	], we, "trim"), t([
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
	], G, "alloy"), t([
		1.7,
		1.46,
		e * 1.18
	], [
		.04,
		.34,
		.04
	], G, "alloy"), t([
		3.8,
		1.64,
		e * .62
	], [
		.04,
		.32,
		.04
	], G, "alloy"), t([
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
	], W, "plain"), t([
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
	], G, "alloy"), t([
		.15,
		2.66,
		0
	], [
		3.1,
		.12,
		2.05
	], W, "plain");
	for (let n of [-1, 1]) t([
		-1.15,
		2.02,
		n * .94
	], [
		.09,
		1.24,
		.09
	], G, "alloy"), e([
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
	], Te, "glass");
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
	], Te, "glass"), t([
		.85,
		2.98,
		0
	], [
		.1,
		.62,
		.1
	], G, "alloy"), t([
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
	], xe, W, Se, "plain", "plain");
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
	], Ce, "plain"), t([
		-1.8,
		4.95,
		0
	], [
		18.2,
		.18,
		6.35
	], W, "plain");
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
		], Te, "glass"), t([
			-1.8,
			2.84,
			n * 3.06
		], [
			17.4,
			.62,
			.1
		], W, "plain");
		for (let e = 0; e < 8; e++) t([
			-10.2 + e * 2.4,
			4,
			n * 3.07
		], [
			.14,
			1.72,
			.08
		], we, "trim");
		t([
			-3.6,
			5.58,
			n * 3.06
		], [
			13.5,
			.06,
			.06
		], G, "alloy"), t([
			-3.6,
			5.26,
			n * 3.06
		], [
			13.5,
			.04,
			.04
		], G, "alloy");
		for (let e = 0; e < 6; e++) t([
			-9.8 + e * 2.5,
			5.3,
			n * 3.06
		], [
			.06,
			.62,
			.06
		], G, "alloy");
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
	], W, "plain");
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
	], G, "alloy");
	t([
		4.2,
		5.85,
		0
	], [
		5.2,
		1.65,
		5.1
	], W, "plain"), t([
		4.1,
		6.76,
		0
	], [
		5.5,
		.18,
		5.35
	], W, "plain"), t([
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
	], Te, "glass");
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
	], Te, "glass");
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
	], we, "trim"), t([
		4.8,
		7.9,
		0
	], [
		.18,
		2.2,
		.18
	], G, "alloy"), t([
		4.8,
		8.5,
		0
	], [
		.14,
		.1,
		1.8
	], G, "alloy"), t([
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
	], xe, n, Ce, "plain", "paint");
	for (let e of [-1, 1]) t([
		-1.8,
		3.72,
		e * 4.75
	], [
		22,
		.55,
		.28
	], W, "plain");
	t([
		15.2,
		4.15,
		0
	], [
		4.2,
		.55,
		4.6
	], Ce, "plain"), t([
		16.8,
		4.55,
		0
	], [
		1.1,
		.45,
		1.8
	], we, "trim");
	let i = 7;
	for (let e = 0; e < 3; e++) {
		let n = -6.8 + e * 6.4;
		for (let e = -1; e <= 1; e++) {
			let a = e * 2.56, o = ge(r, i++) > .35 ? 3 : 2;
			for (let e = 0; e < o; e++) {
				let o = 4.62 + e * 2.48, s = be[Math.floor(ge(r, i++) * be.length)];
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
	], W, "plain"), t([
		-14.6,
		9.5,
		0
	], [
		4.2,
		1.75,
		9.6
	], W, "plain"), t([
		-14.6,
		10.45,
		0
	], [
		4.4,
		.22,
		9.8
	], W, "plain"), e([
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
	], Te, "glass");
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
	], Te, "glass"), t([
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
	], we, "trim"), t([
		-13.8,
		12.2,
		0
	], [
		.22,
		3.4,
		.22
	], G, "alloy"), t([
		-13.8,
		13.1,
		0
	], [
		.16,
		.14,
		2.6
	], G, "alloy"), t([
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
	], xe, n, "#52625a");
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
		], G, "alloy"), t([
			-.5,
			5.98,
			e * 1.39
		], [
			56,
			.32,
			.15
		], W, "plain");
	}
	t([
		-32.1,
		8.3,
		0
	], [
		9.4,
		4.9,
		10.1
	], W, "plain"), t([
		-31.6,
		11.6,
		0
	], [
		7,
		1.7,
		10.9
	], W, "plain");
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
	], Te, "glass"), e([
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
	], W, "plain");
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
	], Te, "glass"), t([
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
	], W, "plain"), t([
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
	], we, "trim"), t([
		-31.1,
		15,
		0
	], [
		.24,
		2.9,
		.24
	], G, "alloy"), t([
		-31.1,
		16.02,
		0
	], [
		.21,
		.14,
		3.1
	], G, "alloy"), t([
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
		parts: de("van")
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
		-2.39,
		.296,
		.856,
		.881,
		.755,
		.755
	],
	[
		-2.32,
		.257,
		.886,
		.915,
		.848,
		.842
	],
	[
		-2.18,
		.228,
		.904,
		.94,
		.909,
		.903
	],
	[
		-1.94,
		.211,
		.913,
		.948,
		.946,
		.935
	],
	[
		-1.52,
		.199,
		.923,
		.954,
		.952,
		.947
	],
	[
		-.91,
		.195,
		.912,
		.943,
		.927,
		.946
	],
	[
		-.18,
		.193,
		.888,
		.925,
		.904,
		.943
	],
	[
		.7,
		.195,
		.889,
		.934,
		.917,
		.941
	],
	[
		1.32,
		.201,
		.891,
		.948,
		.948,
		.939
	],
	[
		1.75,
		.207,
		.851,
		.91,
		.936,
		.929
	],
	[
		2.05,
		.221,
		.812,
		.86,
		.911,
		.892
	],
	[
		2.23,
		.241,
		.766,
		.813,
		.865,
		.848
	],
	[
		2.33,
		.263,
		.735,
		.782,
		.809,
		.8
	],
	[
		2.38,
		.284,
		.72,
		.759,
		.775,
		.77
	]
], kt = {
	sedan: [
		[
			-1.91,
			.96,
			.924
		],
		[
			-1.74,
			1.097,
			.899
		],
		[
			-1.49,
			1.253,
			.859
		],
		[
			-1.18,
			1.389,
			.835
		],
		[
			-.81,
			1.449,
			.827
		],
		[
			-.33,
			1.483,
			.825
		],
		[
			.09,
			1.475,
			.827
		],
		[
			.38,
			1.447,
			.834
		],
		[
			.63,
			1.332,
			.853
		],
		[
			.87,
			1.169,
			.883
		],
		[
			1.035,
			1.048,
			.91
		],
		[
			1.16,
			.955,
			.912
		]
	],
	wagon: [
		[
			-2.26,
			.96,
			.84
		],
		[
			-2.14,
			1.204,
			.835
		],
		[
			-1.96,
			1.43,
			.795
		],
		[
			-1.62,
			1.518,
			.783
		],
		[
			-1.08,
			1.536,
			.78
		],
		[
			-.35,
			1.536,
			.776
		],
		[
			.32,
			1.508,
			.782
		],
		[
			.64,
			1.363,
			.817
		],
		[
			.92,
			1.139,
			.874
		],
		[
			1.14,
			.948,
			.885
		]
	],
	hatchback: [
		[
			-2.22,
			.96,
			.83
		],
		[
			-2.08,
			1.207,
			.818
		],
		[
			-1.84,
			1.432,
			.776
		],
		[
			-1.42,
			1.516,
			.767
		],
		[
			-.82,
			1.532,
			.763
		],
		[
			-.15,
			1.529,
			.761
		],
		[
			.34,
			1.496,
			.772
		],
		[
			.66,
			1.347,
			.805
		],
		[
			.92,
			1.139,
			.862
		],
		[
			1.14,
			.948,
			.88
		]
	],
	suv: [
		[
			-2.28,
			1.08,
			.85
		],
		[
			-2.16,
			1.365,
			.837
		],
		[
			-1.98,
			1.646,
			.795
		],
		[
			-1.6,
			1.726,
			.781
		],
		[
			-.95,
			1.75,
			.775
		],
		[
			-.2,
			1.749,
			.772
		],
		[
			.38,
			1.726,
			.78
		],
		[
			.7,
			1.521,
			.812
		],
		[
			.96,
			1.274,
			.872
		],
		[
			1.16,
			1.06,
			.895
		]
	],
	coupe: [
		[
			-2.12,
			.935,
			.84
		],
		[
			-1.88,
			1.067,
			.824
		],
		[
			-1.52,
			1.218,
			.781
		],
		[
			-1.12,
			1.342,
			.752
		],
		[
			-.64,
			1.382,
			.744
		],
		[
			-.14,
			1.384,
			.744
		],
		[
			.24,
			1.365,
			.751
		],
		[
			.58,
			1.266,
			.779
		],
		[
			.88,
			1.082,
			.854
		],
		[
			1.12,
			.915,
			.89
		]
	],
	luxury: [
		[
			-2.06,
			.985,
			.865
		],
		[
			-1.84,
			1.146,
			.86
		],
		[
			-1.52,
			1.338,
			.822
		],
		[
			-1.14,
			1.479,
			.804
		],
		[
			-.62,
			1.538,
			.796
		],
		[
			-.08,
			1.548,
			.795
		],
		[
			.38,
			1.522,
			.805
		],
		[
			.7,
			1.375,
			.837
		],
		[
			.96,
			1.157,
			.88
		],
		[
			1.16,
			.955,
			.895
		]
	]
}, At = {
	sedan: [-1.25, .48],
	wagon: [null, .47],
	hatchback: [null, .47],
	suv: [null, .53],
	coupe: [-1.24, .44],
	luxury: [-1.28, .51]
}, jt = [
	"#889198",
	"#445f74",
	"#a54c3e",
	"#e0ded5",
	"#2f373e",
	"#4c6d61",
	"#7a6a5e",
	"#b58d52"
];
function Mt(e, t, n = "civil", r) {
	let i = Et(t + e.charCodeAt(0) * 97), a = e === "suv", o = e === "hatchback", s = e === "wagon", c = e === "coupe", l = e === "luxury", u = t === 1 ? 0 : 1, d = (e) => (i() * 2 - 1) * e * u, f = o ? .9 : s ? 1.02 : a ? .99 : c ? .97 : l ? 1.09 : 1, p = a ? 1.04 : o ? .97 : c ? 1.06 : l ? 1.04 : 1, m = f * (1 + d(.032)), h = p * (1 + d(.025)), g = a ? .11 + d(.018) : c ? -.028 + d(.008) : d(.01), _ = a ? .115 : c ? -.025 : .01, v = (a ? .39 : o ? .33 : c ? .36 : l ? .365 : .345) * (1 + d(.025)), y = v + (a ? .091 : .074), b = [
		5,
		6,
		7,
		10
	], x = t === 1 ? l ? 10 : 7 : b[Math.floor(i() * b.length)], S = t === 1 ? l : i() < (l || c ? .65 : .35), C = t === 1 ? c : i() < (c ? .7 : l ? .15 : .38), w = t === 1 || i() < .72, T = s || a, E = o || s || a, D = c, O = c || l, k = (l ? 1.12 : c ? 1.08 : 1) + d(.08), ee = n === "taxi" ? "#eeaf37" : n === "police" ? "#f4f4ed" : t === 1 ? e === "sedan" ? "#889198" : e === "wagon" ? "#5e6b73" : e === "hatchback" ? "#a54c3e" : e === "coupe" ? "#b5282c" : e === "luxury" ? "#1f2a38" : "#4c6d61" : jt[Math.floor(i() * jt.length)];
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
function Nt(e) {
	let { family: t, scaleX: n, scaleZ: r, liftY: i, bodyLiftY: a } = e, o = t === "sedan", s = Ot.map(([e, t, s, c, l, u]) => [
		e * n,
		t + i,
		s + a,
		c + a - (o && e === 1.32 ? .007 : 0),
		(o ? u : l) * r
	]), c = kt[t].map(([e, t, a]) => [
		e * n,
		t + i * .45,
		a * r
	]), l = t === "hatchback" ? 1.47 : 1.52, u = [-l * n, l * n], d = e.twoDoor, f = -1.078 * n, p = -.233 * n, m = (d ? -.58 : -.227) * n, h = .84 * n, g = c[0][0], _ = c.at(-1)[0], v = s[0][0], y = t === "sedan" || t === "coupe" || t === "luxury", b = y ? Math.min(-1.83 * n, g) : c[2][0], x = .64 * r, S = y ? Dt(s, b)[2] : c[2][1] - .02;
	return {
		bodyStations: s,
		cabinStations: c,
		axles: u,
		rearDoorX0: f,
		rearDoorX1: p,
		frontDoorX0: m,
		frontDoorX1: h,
		cabinStart: g,
		cabinEnd: _,
		trunkX0: v,
		trunkX1: b,
		trunkHalfZ: x,
		partSpecs: [
			{
				id: "doorFL",
				label: "Front Left Door",
				group: "doors",
				pivot: [
					h,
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
					h,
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
			...d ? [] : [{
				id: "doorRL",
				label: "Rear Left Door",
				group: "doors",
				pivot: [
					p,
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
					p,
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
				label: y ? "Trunk Lid" : "Tailgate",
				group: "trunk",
				pivot: [
					b,
					S,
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
var Pt = "#1e2329", $ = "#15191e", Ft = "#1b1f24", It = "#2c3138", Lt = "#233039", Rt = "#162028", zt = "#1e2126";
function Bt(e, t, n, r = b) {
	let { bodyStations: a, cabinStations: o, axles: s, rearDoorX0: c, rearDoorX1: l, frontDoorX0: u, frontDoorX1: d, cabinStart: f, cabinEnd: p, trunkX0: m, trunkX1: h, trunkHalfZ: g } = Nt(n), { family: _, livery: v, twoDoor: y, scaleX: x, scaleZ: S, liftY: C, bodyLiftY: w, wheelRadius: T, archRadius: E, spokes: D, panoramicRoof: O, darkTrim: k, fullTailBar: A, roofRails: te, rearSpoiler: j, sportWing: M, quadExhaust: ne, grilleWidthScale: P, paint: re } = n, F = _ === "sedan" || _ === "coupe" || _ === "luxury", I = k ? "#363e47" : "#828e95", ie = k ? "trim" : "alloy", L = [
		0,
		.1,
		.145,
		.34,
		.56,
		.71,
		.775,
		.82,
		.92,
		1
	], ae = _ === "sedan", R = [
		0,
		.034,
		.14,
		.25,
		.39,
		.56,
		.76,
		1
	], z = y ? [[u - .006, u], [d, d + .006]] : [
		[c - .006, c],
		[l, u],
		[d, d + .006]
	], oe = y ? [[-.42 * x, -.28 * x]] : [[-.82 * x, -.68 * x], [.02 * x, .16 * x]], se = (e, t) => e > u && e < d ? t < 0 ? "doorFL" : "doorFR" : !y && e > c && e < l ? t < 0 ? "doorRL" : "doorRR" : "body", ce = /* @__PURE__ */ new Map(), le = /* @__PURE__ */ new Map(), ue = (e, t, n) => {
		let r = t.get(n);
		return r || (r = Dt(e, n), t.set(n, r)), r;
	}, B = (e) => ue(a, ce, e), de = (e) => ue(o, le, e), V = (e, t, n) => {
		let [r, i, , a] = B(e), o = Math.sin(t * Math.PI) * .024, c = (ae ? .011 : .016) * Math.exp(-(((t - .79) / .145) ** 2)), l = Math.min(...s.map((t) => Math.abs(t - e))), u = Math.min(1, l / (E * 1.32)), d = (ae ? .01 * (1 - u ** 2) ** 2 : .024 * (1 - u) ** 2) * Math.sin(t * Math.PI * .85), f = t < .24 ? ((.24 - t) / .24) ** 2 * .042 : 0, p = t > .76 ? ((t - .76) / .24) ** 2 * .022 : 0, m = a * (.952 + .07 * t - .022 * t * t) + o + d + c - f - p;
		return [
			e,
			Q(r, i, t),
			n * m
		];
	}, H = (e, t, n) => {
		let [, r, i] = B(e), a = Math.abs(V(e, 1, n)[2]);
		return [
			e,
			Q(r, i, Math.sqrt(Math.max(0, 1 - (1 - t) ** 2))),
			n * a * (1 - t)
		];
	}, fe = (e) => {
		let t = Math.min(...s.map((t) => Math.abs(t - e)));
		if (t >= E) return 0;
		let [n, r] = B(e), i = T * 2 + .055;
		return Math.min(.88, (i - n) * Math.sqrt(1 - (t / E) ** 2) / (r - n));
	};
	function pe(e, t, n, r, i, a, o, s) {
		let c = t.map(([t, r]) => {
			let i = s?.(t, r, n);
			if (i) return i;
			let a = Ct(St(e(t - .003, r, n), e(t + .003, r, n)), St(e(t, Math.max(0, r - .004), n), e(t, Math.min(1, r + .004), n)));
			return xt([
				n * a[0],
				n * a[1],
				n * a[2]
			]);
		}), l = t.map(([t, r]) => e(t, r, n)), u = l.flatMap((e, t) => Math.hypot(...St(e, l[(t + 1) % l.length])) > 1e-7 ? [t] : []);
		u.length >= 3 && o(u.map((e) => l[e]), c[u[0]], r, i, u.map((e) => c[e]), a);
	}
	function me(t, n, r, i, a, o, s, c, l, u, d = "body", f = e) {
		pe(t, [
			[n, i],
			[r, a],
			[r, o],
			[n, s]
		], c, l, u, d, f);
	}
	let he = s.map((e) => Array.from({ length: 13 }, (t, n) => e - E * Math.cos(n * Math.PI / 12))), ge = a[0][0], U = a.at(-1)[0], _e = wt([
		...a.map((e) => e[0]),
		...Array.from({ length: 19 }, (e, t) => Q(ge, U, (t + 1) / 20)),
		...he.flat(),
		...z.flat(),
		...oe.flat(),
		f,
		h,
		p
	]), ve = -1.25 * x, ye = 1.02 * x, be = [.676 + w, .701 + w], W = [.626 + w, .648 + w], xe = [.788 + w, .814 + w], Se = [.746 + w, .768 + w], Ce = "#655046";
	for (let t of [-1, 1]) {
		let n = N(e, 2), a = (e, r, [i, a], o, s, c, l, u = 1) => {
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
		}, o = U - .38 * x, b = ge + .33 * x;
		a(U, o, [.601 + w, .715 + w], .061, .031, $, "trim", 0), a(U, o, be, .026, .006, "#dce9ec", "dayLamp", 2), a(U, U - .27 * x, W, .048, .007, Ce, i(t), 2), a(ge, b, [.736 + w, .847 + w], .025, .022, "#251d23", "trim", 0), a(ge, b, xe, .021, .006, "#a91a28", "rearPosition", 2), a(ge, ge + .21 * x, Se, .023, .007, Ce, i(t), 2);
		for (let r = 1; r < _e.length; r++) {
			let i = _e[r - 1], a = _e[r], o = (i + a) * .5, l = fe(i), u = fe(a), y = z.some(([e, t]) => e < o && o < t), b = oe.some(([e, t]) => e < o && o < t), x = se(o, t), C = o > s[0] + E && o < s[1] - E;
			for (let r = 1; r < L.length; r++) {
				let [s, f] = [L[r - 1], L[r]], p = r === 1 || _ === "suv" && r === 2, m = r === 2 && C && _ === "luxury", h = y && r >= 3 && r < L.length - 1, g = b && s === .775, S = r <= 2 ? "body" : x, w = v === "police" && s >= .34 && f <= .775 && o > ve && o < ye, T = v === "taxi" && s === .56 && o > c && o < d, E = p ? $ : m ? I : g ? "#535f65" : h ? "#51585d" : w ? "#1f5b99" : T ? "#26282b" : re, D = p ? "trim" : m ? ie : g ? "alloy" : w || T ? "paint" : void 0;
				if (me(V, i, a, Q(l, 1, s), Q(u, 1, s), Q(u, 1, f), Q(l, 1, f), t, E, D, S, n.skin), S !== "body" && r >= 3) {
					let n = V(i, Q(l, 1, s), t), r = V(a, Q(u, 1, s), t), o = V(a, Q(u, 1, f), t), c = V(i, Q(l, 1, f), t), d = (e) => [
						e[0],
						e[1],
						e[2] - t * .055
					];
					e([
						d(n),
						d(c),
						d(o),
						d(r)
					], [
						0,
						0,
						-t
					], Ft, "trim", void 0, S);
				}
			}
			if (!(o > f && o < p)) for (let n = 1; n < R.length; n++) {
				let r = R[n - 1], s = R[n], c = H(o, (r + s) * .5, t), l = Math.abs(c[2]), u = F && o >= m && o <= h && l <= g;
				if (me(H, i, a, r, r, s, s, t, re, void 0, u ? "trunk" : "body"), u) {
					let n = H(i, r, t), o = H(a, r, t), c = H(a, s, t), l = H(i, s, t), u = (e) => [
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
					], Ft, "trim", void 0, "trunk");
				}
			}
			let w = V(i, l, t), T = V(a, u, t);
			if (s.some((e) => Math.abs(o - e) < E)) {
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
						t * .52 * S
					],
					[
						r[0],
						r[1] + .014,
						t * .52 * S
					]
				], [
					0,
					-1,
					0
				], zt, "rubber", void 0, "body");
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
			], Pt, "trim", void 0, "body");
		}
		for (let n of s) r((t, n, r, i, a) => e(t, n, r, i, a, "body"), {
			x: n,
			side: t,
			trackZ: .895 * S,
			radius: T,
			width: _ === "suv" ? .255 : .235,
			segments: 28,
			spokes: D
		}, n > 0);
		if (v === "police") {
			let n = (u + d) / 2;
			ee(e, "POLICE", {
				width: (d - u) * .88,
				height: 1,
				color: "#fffdf3",
				outward: [
					0,
					0,
					t
				],
				part: t < 0 ? "doorFL" : "doorFR",
				point: (e, r) => {
					let i = n + t * e, a = V(i, Q(fe(i), 1, .43 + r * .32), t);
					return a[2] += t * .014, a;
				}
			});
		}
		let C = y ? [[
			u,
			d,
			t < 0 ? "doorFL" : "doorFR"
		]] : [[
			u,
			d,
			t < 0 ? "doorFL" : "doorFR"
		], [
			c,
			l,
			t < 0 ? "doorRL" : "doorRR"
		]];
		for (let [n, r, i] of C) for (let [a, o] of [[n, -1], [r, 1]]) {
			let n = V(a, Q(fe(a), 1, L[2]), t), r = V(a, 1, t), s = [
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
			], Ft, "trim", void 0, i);
		}
		n.draw();
	}
	let we = "#3d444d", G = "#262c33";
	t([
		0,
		.225 + C,
		0
	], [
		4.38 * x,
		.065,
		1.06 * S
	], Pt, "trim", "body"), t([
		-.1 * x,
		.33 + w,
		0
	], [
		2.25 * x,
		.06,
		1.54 * S
	], Ft, "trim", "body"), t([
		-.12 * x,
		.48 + w,
		0
	], [
		1.78 * x,
		.24,
		.26
	], G, "trim", "body"), t([
		.74 * x,
		.8 + w,
		0
	], [
		.5 * x,
		.26,
		1.56 * S
	], G, "trim", "body"), t([
		.52 * x,
		.94 + w,
		0
	], [
		.05,
		.16,
		.32
	], "#2b4252", "alloy", "body"), t([
		.54 * x,
		.9 + w,
		-.39 * S
	], [
		.05,
		.31,
		.31
	], "#444c56", "trim", "body"), t([
		.56 * x,
		.9 + w,
		-.39 * S
	], [
		.06,
		.11,
		.11
	], "#7b848c", "alloy", "body");
	for (let e of [-1, 1]) t([
		.06 * x,
		.5 + w,
		e * .39 * S
	], [
		.5,
		.14,
		.48
	], It, "trim", "body"), t([
		-.17 * x,
		.82 + w,
		e * .39 * S
	], [
		.15,
		.56,
		.46
	], we, "trim", "body"), t([
		-.2 * x,
		1.16 + w,
		e * .39 * S
	], [
		.11,
		.18,
		.24
	], we, "trim", "body");
	t([
		-.76 * x,
		.52 + w,
		0
	], [
		.48,
		.16,
		1.46 * S
	], It, "trim", "body"), t([
		-1.02 * x,
		.84 + w,
		0
	], [
		.16,
		.56,
		1.46 * S
	], we, "trim", "body");
	for (let e of [
		-.46,
		0,
		.46
	]) t([
		-1.05 * x,
		1.15 + w,
		e * S
	], [
		.1,
		.15,
		.22
	], we, "trim", "body");
	t([
		-1.92 * x,
		.46 + w,
		0
	], [
		.56 * x,
		.06,
		1.24 * S
	], Ft, "trim", "body"), t([
		-1.62 * x,
		.68 + w,
		0
	], [
		.08,
		.42,
		1.26 * S
	], Ft, "trim", "body");
	for (let e of [-1, 1]) t([
		-1.92 * x,
		.62 + w,
		e * .6 * S
	], [
		.54 * x,
		.32,
		.06
	], Ft, "trim", "body");
	function Te(t, n) {
		let r = N(e), a = n === 1, o = [...L.map((e) => V(t, e, 1)), ...R.slice(1).map((e) => H(t, e, 1))], s = (e) => {
			let t = o.findIndex((t) => t[1] >= e);
			if (t <= 0) return o[t === 0 ? 0 : o.length - 1][2];
			let n = o[t - 1], r = o[t];
			return Q(n[2], r[2], (e - n[1]) / (r[1] - n[1]));
		}, [, c, l] = B(t), u = (e, r) => {
			let i = Math.min(1, Math.abs(r) / Math.max(.001, s(e))), o = e - w, u = Math.exp(-(((o - (a ? .61 : .71)) / .185) ** 2)), d = Math.exp(-(((o - (a ? .424 : .539)) / .092) ** 2)), f = Math.max(0, Math.min(1, (l - e) / (l - c)));
			return t + n * ((.052 + .046 * u - .036 * d) * (1 - i * i) * f);
		}, d = ([, e, t]) => {
			let r = (u(e + .002, t) - u(e - .002, t)) / .004, i = (u(e, t + .002) - u(e, t - .002)) / .004;
			return xt([
				n,
				-n * r,
				-n * i
			]);
		}, f = o[0][1], p = o.at(-1)[1], m = wt([...o.map((e) => e[1]), ...[
			.37,
			.44,
			.53,
			.64,
			.7,
			.81
		].map((e) => e + w).filter((e) => e > f && e < p)]), h = [
			-1,
			-.83,
			-.62,
			-.3,
			0,
			.3,
			.62,
			.83,
			1
		];
		for (let e = 1; e < m.length; e++) {
			let t = m[e - 1], i = m[e];
			for (let e = 1; e < h.length; e++) {
				let [a, o] = [h[e - 1], h[e]], c = (e, t) => {
					let n = s(e) * t;
					return [
						u(e, n),
						e,
						n
					];
				}, l = [
					c(t, a),
					c(t, o),
					c(i, o),
					c(i, a)
				];
				i === p && l.pop(), r.skin(l, [
					n,
					0,
					0
				], re, "paint", l.map(d), "body");
			}
		}
		let g = (e, t, i, a) => r.add(a)(e.map(([e, t]) => [
			0,
			t + w,
			e * S
		]), [
			n,
			0,
			0
		], t, i), y = (e, t, n, r, i, a, o) => g([
			[-n, e],
			[n, e],
			[r, t],
			[-r, t]
		], i, a, o), b = (e, t, n, r, i) => g(t.map(([t, n]) => [t * e, n]), n, r, i), x = (e, [t, n], r, i, a, o) => b(e, [
			[r, t - w - .008],
			[1, t - w],
			[1, n - w],
			[r, n - w - .008]
		], i, a, o);
		if (a) {
			let e = (_ === "suv" ? .62 : .56) * P;
			y(.329, .503, e * .83, e, "#14181b", "trim", 1), y(.338, .353, e * .82, e * .845, "#353f45", "trim", 2);
			for (let t of [
				.387,
				.433,
				.479
			]) {
				let n = e * Q(.83, .98, (t - .329) / .174);
				y(t, t + .009, n, n, "#2a3138", "trim", 2);
			}
			y(.284, .323, .59, .66, "#22292e", "trim", 1), y(.496, .558, .245, .235, "#302f31", "trim", 3), y(.506, .551, .203, .203, "#c2c7c7", "plain", 4), y(.689, .706, .044, .034, "#9aa7ad", "alloy", 3);
			for (let e of [-1, 1]) {
				b(e, [
					[.615, .35],
					[.69, .36],
					[.744, .532],
					[.655, .499]
				], "#20272b", "trim", 2), b(e, [
					[.31, .62],
					[.7, .603],
					[1, .601],
					[1, .715],
					[.49, .695],
					[.327, .666]
				], "#1c2329", "trim", 2), x(e, be, .338, "#dce9ec", "dayLamp", 4), x(e, W, .664, Ce, i(e), 4);
				for (let [t, n] of [[.439, .498], [.53, .589]]) b(e, [
					[t, .633],
					[n, .635],
					[n + .011, .662],
					[t + .009, .659]
				], "#78909f", "headlamp", 3);
			}
			v === "police" && (b(-1, [
				[.29, .45],
				[.46, .45],
				[.46, .476],
				[.29, .476]
			], "#246be1", "warningBlueA", 5), b(1, [
				[.29, .45],
				[.46, .45],
				[.46, .476],
				[.29, .476]
			], "#d82d39", "warningRedB", 5));
		} else {
			y(.295, .376, .68, .7, "#24292e", "trim", 1), y(.442, .581, .259, .283, "#303237", "trim", 2), y(.465, .557, .201, .201, "#c6caca", "plain", 3), A && (y(.77, .831, .69, .69, "#281f24", "trim", 1), y(.793, .807, .66, .66, "#9d1828", "rearPosition", 3));
			for (let e of [-1, 1]) b(e, [
				[.3, .769],
				[.55, .736],
				[1, .736],
				[1, .847],
				[.49, .838],
				[.3, .817]
			], "#251d23", "trim", 2), x(e, xe, .335, "#a91a28", "rearPosition", 4), x(e, Se, .67, Ce, i(e), 4), b(e, [
				[.46, .817],
				[.687, .817],
				[.688, .839],
				[.475, .837]
			], "#681c29", "brakeLamp", 4), b(e, [
				[.565, .401],
				[.715, .414],
				[.704, .432],
				[.565, .423]
			], "#7b2029", "plain", 3), ne && (b(e, [
				[.423, .307],
				[.654, .322],
				[.651, .353],
				[.433, .349]
			], I, ie, 2), b(e, [
				[.446, .316],
				[.632, .329],
				[.63, .345],
				[.453, .34]
			], "#1b2024", "trim", 3));
			v === "police" && (y(.626, .734, .408, .408, "#1f5b99", "plain", 5), ee(r.add(6), "POLICE", {
				width: .68 * S,
				height: .077,
				color: "#fffdf3",
				outward: [
					-1,
					0,
					0
				],
				point: (e, t) => [
					0,
					.646 + w + t,
					e
				]
			}));
		}
		r.draw();
	}
	Te(ge, -1), Te(U, 1);
	let Ee = (e) => e * e * (3 - 2 * e), De = o.map(([e, t, n], r) => {
		let [, i, a] = B(e);
		if (r === 0 || r === o.length - 1) return [
			e,
			a,
			V(e, 1, 1)[2],
			a - i
		];
		let s = Math.min(e - f, p - e);
		return [
			e,
			t,
			n,
			Q(.037, .058, Ee(Math.min(1, s / (.52 * x))))
		];
	}), Oe = /* @__PURE__ */ new Map(), ke = (e) => ue(De, Oe, e), Ae = (e) => {
		let [t, n, r] = ke(e);
		return [
			e,
			t - r,
			n
		];
	}, [je, Me] = At[_], Ne = je === null ? h : je * x, K = Me * x, Pe = p - .1 * x, q = f + (F ? .114 : .07) * x, Fe = [
		[f, 0],
		[q, (F ? -.08 : -.033) * x],
		[Ne, F ? .035 * x : 0],
		[-.56 * x, 0],
		[.06 * x, 0],
		[K, .065 * x],
		[Pe, .062 * x],
		[p, 0]
	], Ie = /* @__PURE__ */ new Map(), Le = (e, t) => e + ue(Fe, Ie, e)[0] * t * (2 - t), Re = Ne + .027 * x, ze = K - .027 * x, Be = Pe + .036 * x, Ve = q - .036 * x;
	function He(e, t, n) {
		let r = B(e)[1], i = Ae(t)[1], a = /* @__PURE__ */ new Map([[0, e], [1, t]]);
		return (o) => {
			let s = a.get(o);
			if (s !== void 0) return s;
			let c = 0, l = 1;
			for (let a = 0; a < 16; a++) {
				let a = (c + l) * .5, s = Q(e, t, a);
				Q(B(s)[1], Ae(s)[1], o) > Q(r, i, a) + n * 4 * a * (1 - a) ? c = a : l = a;
			}
			let u = Q(e, t, (c + l) * .5);
			return a.set(o, u), u;
		};
	}
	let J = He(f + (F ? y ? .235 : .257 : .158) * x, Ne + (F ? .047 : .078) * x, F ? .028 : .01), Ue = He(p - .085 * x, K + .041 * x, 0), [We, Ge, Ke, Y] = [
		.035,
		.078,
		.918,
		.96
	], X = [
		0,
		We,
		Ge,
		.215,
		.4,
		.61,
		.78,
		Ke,
		Y,
		1
	], qe = N(e, 1), Je = Ne - (F ? .019 : j ? .069 : .048) * x;
	for (let [e, t, n, r, i] of [[
		.228,
		.031,
		$,
		"trim",
		0
	], [
		.19,
		.0165,
		"#701824",
		"brakeLamp",
		1
	]]) {
		let a = e * S, o = t * x;
		qe.add(i)([
			[
				Je - o,
				0,
				-a
			],
			[
				Je - o,
				0,
				a
			],
			[
				Je + o,
				0,
				a
			],
			[
				Je + o,
				0,
				-a
			]
		], [
			0,
			1,
			0
		], n, r);
	}
	let Ye = (e) => Ue(e) - .024 * x, Xe = (e) => (y ? -.58 - .02 * e : -.231 - .042 * e) * x, Z = (e) => (-1.1 + .045 * e) * x, Ze = [
		[J, "pillar"],
		[(e) => J(e) + .024 * x, "frame"],
		..._ === "wagon" || _ === "suv" ? [[(e) => Z(e) - .014 * x, "glass"], [(e) => Z(e) + .014 * x, "post"]] : [],
		[(e) => Xe(e) - .025 * x, "glass"],
		[(e) => Xe(e) + .025 * x, "post"],
		[(e) => Ye(e) - .052 * x * (1 - Ee(Math.min(1, e / .3))), "glass"],
		[Ye, "mirror"],
		[Ue, "frame"],
		[() => p, "pillar"]
	], Qe = Ze.map(([e, t], n) => {
		let r = Ze[n - 1]?.[0] ?? (() => f), i = Math.max(...X.map((t) => e(t) - r(t)));
		return {
			left: r,
			right: e,
			band: t,
			steps: Math.max(1, Math.ceil(i / .128))
		};
	}), $e = wt(Qe.flatMap(({ left: e, right: t, steps: n }) => Array.from({ length: n + 1 }, (r, i) => Q(e(1), t(1), i / n)))), et = $e.map(Ae), tt = _e.map((e) => V(e, 1, 1));
	function nt(e, t) {
		let n = e.findIndex((e) => e[0] > t), r = n < 0 ? e.length - 2 : Math.max(0, n - 1), i = e[r], a = e[r + 1], o = Math.max(0, Math.min(1, (t - i[0]) / (a[0] - i[0])));
		return [
			t,
			Q(i[1], a[1], o),
			Q(i[2], a[2], o)
		];
	}
	let rt = /* @__PURE__ */ new Map();
	function it(e) {
		let t = rt.get(e);
		return t || (t = {
			rail: nt(et, e),
			belt: nt(tt, e)
		}, rt.set(e, t)), t;
	}
	let at = (e, t) => {
		let [n, r, i] = St(Ae(e - .003), Ae(e + .003)), { belt: a, rail: o } = it(e), s = o[1] - a[1], c = Math.max(0, a[2] - o[2]), l = Ct([
			n,
			r,
			i * t
		], s > 1e-6 ? [
			0,
			s,
			-t * c
		] : [
			0,
			1,
			0
		]);
		return xt([
			t * l[0],
			t * l[1],
			t * l[2]
		]);
	}, ot = (e, t, n) => t === 0 ? at(e, n) : void 0, st = (e, t, n) => t === 1 ? at(e, n) : void 0, ct = (e, t, n) => {
		let { belt: r, rail: i } = it(e), a = ke(e)[0] - i[1], o = i[1] - r[1], s = Math.max(0, r[2] - i[2]), c = o > 1e-6 ? a * s / (i[2] * o) : 0, l = Math.min(.26, c / Math.max(.01, 1 - c)), u = 1 - t, d = (Math.sqrt(Math.max(0, 1 - u * u * (1 - l * l))) - l) / (1 - l);
		return [
			e,
			i[1] + a * d,
			n * i[2] * u
		];
	}, lt = (e, t, n) => {
		let { belt: r, rail: i } = it(e), a = Math.max(0, i[1] - r[1]), o = Math.min(.008, a * .025) * (4 * t * (1 - t)) ** 2;
		return [
			e,
			Q(r[1], i[1], t),
			n * (Q(r[2], i[2], t) + o)
		];
	}, ut = wt([
		...$e,
		Ne,
		K,
		ze,
		Re,
		Pe,
		q,
		Be,
		Ve,
		h
	].filter((e) => e >= f && e <= p)), dt = [
		f,
		...y ? [] : [c, l],
		u,
		d,
		p
	].sort((e, t) => e - t);
	function ft(e, t, n) {
		let r = [], i = e.at(-1);
		for (let a of e) {
			let e = n ? i[0] >= t : i[0] <= t, o = n ? a[0] >= t : a[0] <= t;
			o !== e && r.push([t, Q(i[1], a[1], (t - i[0]) / (a[0] - i[0]))]), o && r.push(a), i = a;
		}
		return r;
	}
	for (let n of [-1, 1]) {
		for (let { left: t, right: r, band: i, steps: a } of Qe) {
			let o = i === "pillar" || i === "post";
			for (let s = 1; s < X.length; s++) {
				let [c, l] = [X[s - 1], X[s]], u = c < We || l > Y, d = i !== "pillar" && !u && (i === "frame" || c === We || l === Y), f = i === "glass" && c >= Ge && l <= Ke, p = d ? "alloy" : f ? "glass" : i === "pillar" || u ? "paint" : "trim", m = d ? "#b9c3c6" : f ? Lt : i === "pillar" || u ? re : i === "post" ? "#090e11" : $;
				for (let i = 0; i < a; i++) {
					let s = (e, n) => [Q(t(e), r(e), n / a), e], u = s(c, i), d = s(c, i + 1), f = c === 0 ? _e.filter((e) => e > u[0] && e < d[0]).map((e) => [e, 0]) : [], h = [
						s(l, i + 1),
						s(l, i),
						u,
						...f,
						d
					];
					if (o) pe(lt, h, n, m, p, "body", e, st);
					else {
						let t = Math.min(...h.map(([e]) => e)), r = Math.max(...h.map(([e]) => e));
						for (let i = 1; i < dt.length; i++) {
							let a = dt[i - 1], o = dt[i];
							if (a >= r || o <= t) continue;
							let s = ft(h, a, !0);
							if (s.length < 3) continue;
							let c = ft(s, o, !1);
							c.length >= 3 && pe(lt, c, n, m, p, se((a + o) * .5, n), e, st);
						}
					}
				}
			}
		}
		for (let e = 1; e < ut.length; e++) {
			let [t, r] = [ut[e - 1], ut[e]], i = (t + r) * .5;
			for (let e = 1; e < R.length; e++) {
				let [a, o] = [R[e - 1], R[e]], s = e === 1, c = i > K && i < Pe, l = i > q && i < Ne, u = i > ze && i < Be || i < Re && i > Ve, d = !s && (c || l), f = !F && i < h ? "trunk" : "body", p = !s && u && !d;
				pe(ct, [
					[Le(t, a), a],
					[Le(r, a), a],
					[Le(r, o), o],
					[Le(t, o), o]
				], n, d ? Lt : p ? $ : re, d ? "glass" : p ? "trim" : "paint", f, qe.skin, ot);
			}
		}
		let r = n < 0 ? "doorFL" : "doorFR", i = lt(.748 * x, .07, n);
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
			], u ? $ : re, u ? "trim" : void 0, void 0, r);
		}
		if (e(s[0], [
			0,
			0,
			-n
		], $, "trim", void 0, r), e(s.at(-1), [
			0,
			0,
			n
		], re, void 0, void 0, r), te) {
			let e = -.68 * x, r = de(e)[0] + .02, i = n * (de(e)[1] - .095 * S);
			t([
				e,
				r,
				i
			], [
				1.95 * x,
				.032,
				.036
			], I, ie, "body");
			for (let a of [e - .79 * x, e + .79 * x]) {
				let e = 1 - Math.abs(i) / it(a).rail[2], o = ct(a, Math.max(0, e), n)[1], s = r - o;
				s > 0 && t([
					a,
					o + s * .48,
					i
				], [
					.1,
					s,
					.042
				], I, ie, "body");
			}
		}
	}
	if (qe.draw(), j && t([
		h + .025 * x,
		o[2][1] + .018,
		0
	], [
		.17 * x,
		.04,
		o[2][1] > 1.55 ? 1.38 * S : 1.32 * S
	], $, "trim", "trunk"), M) {
		let e = -2.22 * x, n = 1.035 + w;
		t([
			e,
			n,
			0
		], [
			.22,
			.028,
			1.48 * S
		], $, "trim", "trunk");
		for (let r of [-1, 1]) t([
			e + .02,
			n - .055,
			r * .42 * S
		], [
			.12,
			.1,
			.026
		], $, "trim", "trunk"), t([
			e,
			n - .008,
			r * .74 * S
		], [
			.25,
			.075,
			.02
		], $, "trim", "trunk");
	}
	let pt = de(-.2 * x)[0];
	v === "taxi" ? (t([
		-.15 * x,
		pt + .085,
		0
	], [
		.24,
		.14,
		.54
	], "#ffe596", "headlamp", "body"), t([
		-.15 * x,
		pt + .015,
		0
	], [
		.28,
		.03,
		.58
	], $, "trim", "body")) : v === "police" && (ee(e, "POLICE", {
		width: 1.15 * S,
		height: .2 * x,
		color: "#174370",
		outward: [
			0,
			1,
			0
		],
		point: (e, t) => {
			let n = 1.97 * x - t, r = -e, i = Math.abs(V(n, 1, 1)[2]), a = 1 - Math.min(1, Math.abs(r) / i), o = H(n, a, r < 0 ? -1 : 1);
			return o[1] += .012, o;
		}
	}), t([
		-.18 * x,
		pt + .03,
		0
	], [
		.34,
		.05,
		1.08
	], $, "trim", "body"), t([
		-.18 * x,
		pt + .095,
		0
	], [
		.26,
		.085,
		.24
	], "#d4dde4", "alloy", "body"), t([
		-.18 * x,
		pt + .095,
		-.34
	], [
		.28,
		.09,
		.36
	], "#246be1", "warningBlueA", "body"), t([
		-.18 * x,
		pt + .095,
		.34
	], [
		.28,
		.09,
		.36
	], "#e02a36", "warningRedB", "body"));
}
function Vt(e, t, n, r) {
	let { partSpecs: i } = Nt(e), a = e.paint, o = () => ({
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
	let u = (e) => e === a ? "paint" : e === Lt || e === Rt ? "glass" : "trim";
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
	}, i = Yt(), a = rt(e), o = a ? it(e, n) : void 0, c = a ? o.paint : e === "van" ? B(e, n) : Gt[e], l = "#314a56", u = "#262e32", d = (e) => t === "all" || t === "paint" == (e === c), f = (e) => e === c ? "paint" : e === l ? "glass" : "trim";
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
	if (b) return Bt(m, h, Mt(b.family, n, b.livery, c)), r;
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
		let e = Mt(r.family, t, r.livery);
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
];
//#endregion
//#region src/vehicles/vehicleLod.ts
function en(e) {
	return (t, n) => {
		let { x: r, side: i, radius: a, trackZ: o } = n, s = n.width ?? .235, c = i * o, l = i * (o - s), u = a * .62, d = n.alloyColor ?? "#9ea8b2", f = "#1f2328", p = Math.PI * 2 / e;
		for (let n = 0; n < e; n++) {
			let e = n * p, o = (n + 1) * p, s = Math.cos(e), m = Math.sin(e), h = Math.cos(o), g = Math.sin(o), _ = Math.cos(e + p * .5), v = Math.sin(e + p * .5), y = [
				r + a * s,
				a + a * m,
				c
			], b = [
				r + a * h,
				a + a * g,
				c
			], x = [
				r + a * s,
				a + a * m,
				l
			];
			t([
				y,
				b,
				[
					r + a * h,
					a + a * g,
					l
				],
				x
			], [
				_,
				v,
				0
			], f, "rubber");
			let S = [
				r + u * s,
				a + u * m,
				c
			], C = [
				r + u * h,
				a + u * g,
				c
			];
			t([
				y,
				S,
				C,
				b
			], [
				0,
				0,
				i
			], f, "rubber"), t([
				[
					r,
					a,
					c
				],
				S,
				C
			], [
				0,
				0,
				i
			], d, "alloy");
		}
	};
}
function tn(e, t, n) {
	if (!t || t.positions.length === 0) return e;
	let r = {
		positions: e.positions.slice(),
		normals: e.normals.slice(),
		uvs: e.uvs.slice(),
		colors: e.colors.slice(),
		indices: e.indices.slice(),
		skipTangentGeneration: !0
	}, i = r.positions.length / 3, [a, o, c] = n("#1a2732"), l = s("glass"), u = t.positions.length / 3;
	for (let e = 0; e < u; e++) {
		let n = e * 3;
		r.positions.push(t.positions[n], t.positions[n + 1], t.positions[n + 2]), r.normals.push(t.normals[n], t.normals[n + 1], t.normals[n + 2]), r.uvs.push(l, .5), r.colors.push(a, o, c, 1);
	}
	for (let e = 0; e < t.indices.length; e++) r.indices.push(i + t.indices[e]);
	return r;
}
function nn(e, t, n = !0) {
	if (e.indices.length === 0 || t <= 0) return e;
	let r = 1 / t, i = e.positions.length / 3, a = /* @__PURE__ */ new Map(), o = new Int32Array(i), s = [], c = [], l = [], u = [], d = [];
	for (let t = 0; t < i; t++) {
		let i = t * 3, f = t * 2, p = t * 4, m = e.positions[i], h = e.positions[i + 1], g = e.positions[i + 2], _ = e.normals[i], v = e.normals[i + 1], y = e.normals[i + 2], b = e.uvs[f], x = Math.round(m * r), S = Math.round(h * r), C = Math.round(g * r), w = Math.round(b * 16), T = n ? `${w}:${n ? (_ > .55 ? 1 : _ < -.55 ? 2 : 0) + (v > .55 ? 3 : v < -.55 ? 6 : 0) + (y > .55 ? 9 : y < -.55 ? 18 : 0) : 0}:${x},${S},${C}` : `${w}:${x},${S},${C}`, E = a.get(T);
		E === void 0 && (E = d.length, a.set(T, E), s.push(0, 0, 0), c.push(0, 0, 0), l.push(0, 0, 0, 0), u.push(0, 0), d.push(0)), o[t] = E;
		let D = E * 3, O = E * 2, k = E * 4;
		s[D] += m, s[D + 1] += h, s[D + 2] += g, c[D] += _, c[D + 1] += v, c[D + 2] += y, u[O] += b, u[O + 1] += e.uvs[f + 1], l[k] += e.colors[p], l[k + 1] += e.colors[p + 1], l[k + 2] += e.colors[p + 2], l[k + 3] += e.colors[p + 3], d[E] += 1;
	}
	let f = [], p = new Uint8Array(d.length), m = /* @__PURE__ */ new Set(), h = (t * t * .015) ** 2;
	for (let t = 0; t < e.indices.length; t += 3) {
		let n = o[e.indices[t]], r = o[e.indices[t + 1]], i = o[e.indices[t + 2]];
		if (n === r || r === i || n === i) continue;
		let a = n < r && n < i ? 0 : r < i ? 1 : 2, c = `${a === 0 ? n : a === 1 ? r : i}:${a === 0 ? r : a === 1 ? i : n}:${a === 0 ? i : a === 1 ? n : r}`;
		if (m.has(c)) continue;
		let l = d[n], u = d[r], g = d[i], _ = s[n * 3] / l, v = s[n * 3 + 1] / l, y = s[n * 3 + 2] / l, b = s[r * 3] / u - _, x = s[r * 3 + 1] / u - v, S = s[r * 3 + 2] / u - y, C = s[i * 3] / g - _, w = s[i * 3 + 1] / g - v, T = s[i * 3 + 2] / g - y, E = x * T - S * w, D = S * C - b * T, O = b * w - x * C;
		E * E + D * D + O * O < h || (m.add(c), f.push(n, r, i), p[n] = 1, p[r] = 1, p[i] = 1);
	}
	let g = new Int32Array(d.length).fill(-1), _ = [], v = [], y = [], b = [];
	for (let e = 0; e < d.length; e++) {
		if (!p[e]) continue;
		g[e] = _.length / 3;
		let t = 1 / d[e], n = e * 3, r = e * 2, i = e * 4;
		_.push(s[n] * t, s[n + 1] * t, s[n + 2] * t);
		let a = c[n], o = c[n + 1], f = c[n + 2], m = Math.hypot(a, o, f) || 1;
		v.push(a / m, o / m, f / m), y.push(u[r] * t, u[r + 1] * t), b.push(l[i] * t, l[i + 1] * t, l[i + 2] * t, l[i + 3] * t);
	}
	let x = Array(f.length);
	for (let e = 0; e < f.length; e++) x[e] = g[f[e]];
	return {
		positions: _,
		normals: v,
		uvs: y,
		colors: b,
		indices: x,
		skipTangentGeneration: !0
	};
}
function rn(e, t) {
	let n = e === "cargoShip" || e === "tanker" || e === "carFerry" || e === "touristShip" || e === "airliner", r = e === "bus" || e === "tractor" || e === "trailer" || e === "islandPlane" || e === "helicopter" || e === "bayBoat";
	return t === "mid" ? n ? .4 : r ? .16 : .13 : n ? .95 : r ? .36 : .3;
}
//#endregion
//#region src/api/index.ts
var an = "1.5.0";
function on(e) {
	return e ? Qt.filter((t) => !(e.category && t.category !== e.category || e.brand && t.brand.toLowerCase() !== e.brand.toLowerCase() || e.kind && t.kind !== e.kind)) : Qt;
}
function sn(e) {
	return Qt.find((t) => t.kind === e) ?? Qt[0];
}
function cn(e) {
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
function ln(e, t) {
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
function un() {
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
		return cn(r.body.details);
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
var dn = 192, fn = /* @__PURE__ */ new Map();
function pn(e, t = 1, n) {
	let r = n?.lod ?? "near", i = r === "near" ? n?.mode ?? "traffic" : "traffic", a = r === "near" && !!n?.animateWheels, o = `${e}:${t}:${i}:${r}:${Number(a)}`, s = fn.get(o);
	if (s) return fn.delete(o), fn.set(o, s), s;
	let c = sn(e), l = a ? un() : void 0, u = Zt(e, t, r === "near" ? l?.emit : en(r === "mid" ? 10 : 8)), d;
	if (u) {
		let { model: n, defaultPaint: a } = u;
		if (i === "traffic") {
			let o = n.parts.length > 0 ? ln(n.body.details, n.parts.map((e) => ({
				mesh: e.details,
				pivot: e.pivot
			}))) : n.body.details, s = n.parts.length > 0 ? ln(n.body.paint, n.parts.map((e) => ({
				mesh: e.paint,
				pivot: e.pivot
			}))) : n.body.paint, l = n.parts.length > 0 ? ln(n.body.glass, n.parts.map((e) => ({
				mesh: e.glass,
				pivot: e.pivot
			}))) : n.body.glass, u = null;
			if (r === "near") u = cn(l);
			else {
				let t = rn(e, r), n = r === "mid";
				o = nn(tn(o, l, Jt), t, n), s && s.positions.length > 0 && (s = nn(s, t, n));
			}
			let f = cn(o), p = cn(s);
			d = {
				kind: e,
				seed: t,
				mode: i,
				lod: r,
				spec: c,
				defaultPaint: a,
				body: {
					details: f,
					paint: p,
					glass: u
				},
				parts: [],
				totalTriangles: f.triangleCount + (p?.triangleCount ?? 0) + (u?.triangleCount ?? 0),
				totalVertices: f.vertexCount + (p?.vertexCount ?? 0) + (u?.vertexCount ?? 0)
			};
		} else {
			let o = cn(n.body.details), s = cn(n.body.paint), l = cn(n.body.glass), u = o.triangleCount + (s?.triangleCount ?? 0) + (l?.triangleCount ?? 0), f = o.vertexCount + (s?.vertexCount ?? 0) + (l?.vertexCount ?? 0), p = n.parts.map((e) => {
				let t = cn(e.details), n = cn(e.paint), r = cn(e.glass);
				return u += (t?.triangleCount ?? 0) + (n?.triangleCount ?? 0) + (r?.triangleCount ?? 0), f += (t?.vertexCount ?? 0) + (n?.vertexCount ?? 0) + (r?.vertexCount ?? 0), {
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
			d = {
				kind: e,
				seed: t,
				mode: i,
				lod: r,
				spec: c,
				defaultPaint: a,
				body: {
					details: o,
					paint: s,
					glass: l
				},
				parts: p,
				totalTriangles: u,
				totalVertices: f
			};
		}
	} else {
		let n = cn(Xt(e, c.paintable ? "details" : "all")), a = c.paintable ? cn(Xt(e, "paint")) : null;
		d = {
			kind: e,
			seed: t,
			mode: i,
			lod: r,
			spec: c,
			defaultPaint: c.defaultPaint,
			body: {
				details: n,
				paint: a,
				glass: null
			},
			parts: [],
			totalTriangles: n.triangleCount + (a?.triangleCount ?? 0),
			totalVertices: n.vertexCount + (a?.vertexCount ?? 0)
		};
	}
	if (l?.groups.size) {
		let e = [...l.groups.values()], { totalTriangles: t, totalVertices: n } = d;
		for (let { rotating: r, caliper: i, mounts: a } of e) {
			let e = a.filter((e) => e.steers).length;
			t += r.triangleCount * a.length + (i?.triangleCount ?? 0) * e, n += r.vertexCount * a.length + (i?.vertexCount ?? 0) * e;
		}
		d = {
			...d,
			wheels: e,
			totalTriangles: t,
			totalVertices: n
		};
	}
	if (fn.size >= dn) {
		let e = fn.keys().next().value;
		e !== void 0 && fn.delete(e);
	}
	return fn.set(o, d), d;
}
function mn() {
	fn.clear();
}
function hn() {
	return {
		entries: fn.size,
		maxEntries: dn
	};
}
function gn(e, t = 0, n = 1, r = /* @__PURE__ */ new Float32Array(16)) {
	let i = Math.cos(t) * n, a = Math.sin(t) * n;
	return r[0] = i, r[1] = 0, r[2] = -a, r[3] = 0, r[4] = 0, r[5] = n, r[6] = 0, r[7] = 0, r[8] = a, r[9] = 0, r[10] = i, r[11] = 0, r[12] = e[0], r[13] = e[1], r[14] = e[2], r[15] = 1, r;
}
function _n(e, t) {
	let n = t?.defaultMaxInstances ?? 64, r = t?.castShadows ?? !0, i = c(e.getEngine().getDevice()), a = /* @__PURE__ */ new Map(), o = /* @__PURE__ */ new Map(), s = /* @__PURE__ */ new Map(), l = 1, u = !1;
	async function d(t, s, c = n) {
		let l = `${t}:${s}`, d = a.get(l);
		if (d) return d;
		let f = o.get(l);
		if (f) return f;
		let p = (async () => {
			let n = pn(t, s, { mode: "traffic" }), d = await e.add.instancedMesh(n.body.details, c, 0).name(`fleet/${t}/${s}/details`).castShadows(r).build();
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
			let r = l++, i = n.ids.length, a = e.matrix ? new Float32Array(e.matrix) : gn(e.position ?? [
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
			t instanceof Float32Array ? a.set(t) : gn(t.position, t.yaw ?? 0, t.scale ?? 1, a), r.details.setInstanceMatrix(i, a), r.paint?.setInstanceMatrix(i, a), r.glass?.setInstanceMatrix(i, a);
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
export { an as API_VERSION, $t as PAINT_SWATCHES, Qt as VEHICLE_CATALOG, mn as clearAssetCache, gn as composeVehicleMatrix, _n as createVehicleFleet, c as createVehicleMaterials, hn as getAssetCacheStats, re as getEmergencyLightPhase, pn as getVehicleAsset, sn as getVehicleSpec, on as listVehicles, Jt as rgb, qt as srgbToLinear, s as vehicleFinishUv };
