import "@fontsource/inter/300.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/800.css";
import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";

/**
 * Promo produit sobre : plans lents sur les photos, étalonnage commun, typo discrète.
 * Les textes se changent dans PLANS et dans la carte de fin.
 */

const FONDU = 10;
const ease = Easing.bezier(0.45, 0, 0.2, 1);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const ETALONNAGE = "contrast(1.1) saturate(0.78) brightness(0.9)";

type Plan = {
  src: string;
  debut: number;
  duree: number;
  /** zoom de départ et d'arrivée */
  zoom: [number, number];
  /** position de l'image (object-position), départ → arrivée, en % horizontal / vertical */
  pos: [[number, number], [number, number]];
  num?: string;
  titre?: string;
  bandeau?: boolean;
};

const PLANS: Plan[] = [
  { src: "p7/outil-entier.jpg", debut: 55, duree: 95, zoom: [1.25, 1.0], pos: [[50, 40], [50, 40]], num: "01", titre: "Un outil, deux extrémités" },
  { src: "p7/fourche.jpg", debut: 150, duree: 80, zoom: [1.0, 1.12], pos: [[50, 35], [50, 30]], num: "02", titre: "Fourche" },
  { src: "p7/lame-34.jpg", debut: 230, duree: 80, zoom: [1.05, 1.0], pos: [[30, 50], [46, 50]], num: "03", titre: "Lame coudée" },
  { src: "p7/stries.jpg", debut: 310, duree: 70, zoom: [1.0, 1.1], pos: [[50, 38], [50, 40]], num: "04", titre: "Surface striée" },
  { src: "p7/logo.jpg", debut: 380, duree: 70, zoom: [1.08, 1.0], pos: [[50, 50], [50, 50]], bandeau: true },
];
export const P7_DURATION = 540;

export const PromoP7: React.FC = () => {
  const f = useCurrentFrame();
  const { width: W, height: H } = useVideoConfig();

  return (
    <AbsoluteFill style={{ backgroundColor: "#0b0b0b", fontFamily: "Inter, sans-serif", overflow: "hidden" }}>
      <Ouverture f={f} W={W} />
      {PLANS.map((p) => (
        <PlanVue key={p.src} plan={p} f={f} W={W} H={H} />
      ))}
      <Fin f={f} W={W} H={H} />
    </AbsoluteFill>
  );
};

const Ouverture: React.FC<{ f: number; W: number }> = ({ f, W }) => {
  const a = interpolate(f, [6, 26], [0, 1], { ...clamp, easing: ease });
  const b = interpolate(f, [16, 36], [0, 1], { ...clamp, easing: ease });
  const sortie = interpolate(f, [48, 60], [1, 0], clamp);
  if (f > 62) return null;
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", color: "white", opacity: sortie }}>
      <div style={{ fontSize: W * 0.022, fontWeight: 500, letterSpacing: W * 0.012, opacity: a * 0.6, marginBottom: W * 0.03 }}>
        SET BREACHING
      </div>
      <div
        style={{
          fontSize: W * 0.3,
          fontWeight: 800,
          lineHeight: 1,
          opacity: a,
          letterSpacing: interpolate(a, [0, 1], [W * 0.04, -W * 0.004]),
        }}
      >
        P7
      </div>
      <div
        style={{
          fontSize: W * 0.06,
          fontWeight: 300,
          letterSpacing: W * 0.008,
          marginTop: W * 0.01,
          opacity: b,
          transform: `translateY(${(1 - b) * 16}px)`,
        }}
      >
        MultiPry
      </div>
    </AbsoluteFill>
  );
};

const PlanVue: React.FC<{ plan: Plan; f: number; W: number; H: number }> = ({ plan, f, W, H }) => {
  const { debut, duree } = plan;
  if (f < debut - FONDU || f > debut + duree + FONDU) return null;
  const t = interpolate(f, [debut - FONDU, debut + duree + FONDU], [0, 1], clamp);
  const opacite = interpolate(f, [debut - FONDU, debut, debut + duree, debut + duree + FONDU], [0, 1, 1, 0], clamp);
  const zoom = interpolate(t, [0, 1], plan.zoom);
  const px = interpolate(t, [0, 1], [plan.pos[0][0], plan.pos[1][0]]);
  const py = interpolate(t, [0, 1], [plan.pos[0][1], plan.pos[1][1]]);

  const image = (
    <Img
      src={staticFile(plan.src)}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        objectFit: "cover",
        objectPosition: `${px}% ${py}%`,
        transform: `scale(${zoom})`,
        filter: ETALONNAGE,
      }}
    />
  );

  return (
    <AbsoluteFill style={{ opacity: opacite }}>
      {plan.bandeau ? (
        <AbsoluteFill style={{ justifyContent: "center" }}>
          <div style={{ position: "relative", width: W, height: (W * 924) / 2048, overflow: "hidden" }}>{image}</div>
          <Marque f={f} debut={debut} W={W} H={H} />
        </AbsoluteFill>
      ) : (
        <>
          {image}
          <AbsoluteFill
            style={{
              background:
                "radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 45%, rgba(0,0,0,0.55) 100%), linear-gradient(180deg, rgba(0,0,0,0) 60%, rgba(0,0,0,0.7) 100%)",
            }}
          />
        </>
      )}
      {plan.titre && <Legende f={f} debut={debut} num={plan.num!} titre={plan.titre} W={W} H={H} />}
    </AbsoluteFill>
  );
};

const Legende: React.FC<{ f: number; debut: number; num: string; titre: string; W: number; H: number }> = ({
  f,
  debut,
  num,
  titre,
  W,
  H,
}) => {
  const ligne = interpolate(f, [debut + 4, debut + 22], [0, 1], { ...clamp, easing: ease });
  const texte = interpolate(f, [debut + 10, debut + 28], [0, 1], { ...clamp, easing: ease });
  return (
    <div style={{ position: "absolute", left: W * 0.08, right: W * 0.08, bottom: H * 0.08, color: "white" }}>
      <div style={{ display: "flex", alignItems: "center", gap: W * 0.025, marginBottom: W * 0.025 }}>
        <span style={{ fontSize: W * 0.024, fontWeight: 500, letterSpacing: W * 0.006, opacity: 0.75 }}>{num}</span>
        <span style={{ height: 1, width: W * 0.14 * ligne, background: "rgba(255,255,255,0.7)" }} />
      </div>
      <div style={{ overflow: "hidden" }}>
        <div
          style={{
            fontSize: W * 0.062,
            fontWeight: 500,
            letterSpacing: -W * 0.0008,
            transform: `translateY(${(1 - texte) * 100}%)`,
            opacity: texte,
          }}
        >
          {titre}
        </div>
      </div>
    </div>
  );
};

const Marque: React.FC<{ f: number; debut: number; W: number; H: number }> = ({ f, debut, W, H }) => {
  const a = interpolate(f, [debut + 8, debut + 26], [0, 1], { ...clamp, easing: ease });
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: H * 0.5 + (W * 924) / 2048 / 2 + W * 0.06,
        textAlign: "center",
        color: "white",
        opacity: a,
        fontSize: W * 0.026,
        fontWeight: 300,
        letterSpacing: W * 0.01,
      }}
    >
      CONÇU PAR SET BREACHING
    </div>
  );
};

const Fin: React.FC<{ f: number; W: number; H: number }> = ({ f, W, H }) => {
  const debut = 450;
  if (f < debut - FONDU) return null;
  const fond = interpolate(f, [debut - FONDU, debut + 30], [0, 1], clamp);
  const a = interpolate(f, [debut + 12, debut + 34], [0, 1], { ...clamp, easing: ease });
  const b = interpolate(f, [debut + 24, debut + 46], [0, 1], { ...clamp, easing: ease });
  const zoom = interpolate(f, [debut, P7_DURATION], [1.08, 1.0]);
  return (
    <AbsoluteFill style={{ opacity: interpolate(f, [debut - FONDU, debut], [0, 1], clamp) }}>
      {/* L'outil entier en fond, très assombri */}
      <Img
        src={staticFile("p7/outil-profil.jpg")}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `scale(${zoom})`,
          filter: `${ETALONNAGE} brightness(${interpolate(fond, [0, 1], [0.9, 0.28])}) blur(${fond * 6}px)`,
        }}
      />
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", color: "white", textAlign: "center" }}>
        <div style={{ fontSize: W * 0.13, fontWeight: 800, lineHeight: 1, opacity: a, transform: `translateY(${(1 - a) * 20}px)` }}>
          P7 <span style={{ fontWeight: 300 }}>MultiPry</span>
        </div>
        <div style={{ width: W * 0.12 * b, height: 1, background: "rgba(255,255,255,0.6)", margin: `${W * 0.05}px 0` }} />
        <div style={{ fontSize: W * 0.03, fontWeight: 300, letterSpacing: W * 0.012, opacity: b }}>OUTIL DE FORCEMENT MULTI-USAGE</div>
        <div style={{ fontSize: W * 0.022, fontWeight: 500, letterSpacing: W * 0.008, opacity: b * 0.55, marginTop: W * 0.025 }}>
          SET BREACHING · MOE-014
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
