import "@fontsource/inter/400.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/800.css";
import "@fontsource/inter/900.css";
import React from "react";
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

/* ------------------------------------------------------------------ */
/*  Réglages : c'est ici que tu changes tes photos et tes textes       */
/* ------------------------------------------------------------------ */

type Reglage = { label: string; de: number; a: number; min: number; max: number };

export type Props = {
  /** Fichiers à mettre dans le dossier public/ */
  avant: string;
  apres: string;
  /** Largeur / hauteur de tes photos (4:5 = 0.8, 3:2 = 1.5, 2:3 = 0.667, carré = 1) */
  ratio: number;
  pseudo: string;
  titre: string;
  /** Petite info technique affichée sur la photo brute */
  infoBrute: string;
  /** Curseurs façon Lightroom qui s'animent pendant la vue éclatée */
  reglages: Reglage[];
  /** Afficher le panneau de curseurs pendant la vue éclatée */
  afficherReglages: boolean;
};

export const schemaDefaults: Props = {
  afficherReglages: false,
  avant: "avant.jpg",
  apres: "apres.jpg",
  ratio: 0.8,
  pseudo: "@ton.compte",
  titre: "La retouche",
  infoBrute: "RAW · ISO 100 · f/8 · 1/250 s",
  reglages: [
    { label: "Exposition", de: 0, a: 0.65, min: -2, max: 2 },
    { label: "Contraste", de: 0, a: 32, min: -100, max: 100 },
    { label: "Hautes lumières", de: 0, a: -48, min: -100, max: 100 },
    { label: "Ombres", de: 0, a: 41, min: -100, max: 100 },
    { label: "Température", de: 0, a: 18, min: -100, max: 100 },
    { label: "Saturation", de: 0, a: 26, min: -100, max: 100 },
  ],
};

/* ------------------------------------------------------------------ */
/*  Découpage (en images, 30 par seconde)                              */
/* ------------------------------------------------------------------ */

const T = {
  introFin: 70, // la photo brute arrive en 3D
  aplat: 115, // la carte se met de face
  slideDebut: 125,
  slideFin: 235, // balayage avant → après
  eclateDebut: 245,
  eclateFin: 345, // vue éclatée des calques + curseurs
  finalDebut: 350, // plein écran, Ken Burns
};
export const DURATION = 465;

const ease = Easing.bezier(0.65, 0, 0.35, 1);
const kf = (f: number, points: [number, number][], easing = ease) =>
  interpolate(
    f,
    points.map((p) => p[0]),
    points.map((p) => p[1]),
    { easing, extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

/* ------------------------------------------------------------------ */

export const AvantApres: React.FC<Props> = (props) => {
  const f = useCurrentFrame();
  const { width: W, height: H, fps } = useVideoConfig();
  const vertical = H / W > 1.5;

  // Taille de la carte photo : tient dans le cadre quel que soit le ratio
  const maxW = W * 0.88;
  const maxH = H * (vertical ? 0.56 : 0.66);
  const cardW = Math.min(maxW, maxH * props.ratio);
  const cardH = cardW / props.ratio;

  /* ---------- Caméra / transformations de la carte ---------- */
  const arrive = spring({ frame: f, fps, config: { damping: 18, mass: 1.1, stiffness: 70 } });
  const flotte = Math.sin(f / 18) * 1.5;

  const eclate = kf(f, [
    [T.eclateDebut, 0],
    [T.eclateDebut + 30, 1],
    [T.eclateFin - 20, 1],
    [T.eclateFin + 5, 0],
  ]);
  const ecart = kf(f, [
    [T.eclateDebut + 10, 0],
    [T.eclateDebut + 45, 1],
    [T.eclateFin - 25, 1],
    [T.eclateFin, 0],
  ]);
  const plein = kf(f, [
    [T.finalDebut, 0],
    [T.finalDebut + 30, 1],
  ]);

  const rotX =
    interpolate(arrive, [0, 1], [38, 9]) * kf(f, [[T.introFin, 1], [T.aplat, 0]]) +
    eclate * 56 +
    (f < T.aplat ? flotte : 0);
  const rotY =
    interpolate(arrive, [0, 1], [-55, 14]) * kf(f, [[T.introFin, 1], [T.aplat, 0]]) +
    (f < T.aplat ? flotte * 1.4 : 0);
  const rotZ = interpolate(arrive, [0, 1], [-10, -3]) * kf(f, [[T.introFin, 1], [T.aplat, 0]]) - eclate * 34;
  const posZ = interpolate(arrive, [0, 1], [-2200, 0]);
  const posY = props.afficherReglages ? -eclate * H * (vertical ? 0.06 : 0.1) : eclate * H * 0.06;

  // Plan final : la photo entière, sans recadrage, au-dessus du texte « APRÈS »
  const zoneHaut = H * (vertical ? 0.12 : 0.05);
  const zoneH = H * (vertical ? 0.6 : 0.6);
  const ajuste = Math.min((W * 0.92) / cardW, zoneH / cardH);
  const decalFinal = zoneHaut + zoneH / 2 - (H / 2 - (vertical ? H * 0.02 : 0));
  const kenBurns = interpolate(f, [T.finalDebut, DURATION], [1, 1.03]);
  const echelle =
    interpolate(eclate, [0, 1], [1, props.afficherReglages ? 0.62 : 0.72]) * interpolate(plein, [0, 1], [1, ajuste]) * (plein > 0 ? kenBurns : 1);
  const rayon = interpolate(plein, [0, 1], [26, 18]);

  /* ---------- Balayage avant / après ---------- */
  const p = kf(f, [
    [T.slideDebut, 0],
    [T.slideDebut + 40, 0.72],
    [T.slideDebut + 62, 0.28],
    [T.slideFin - 8, 1],
  ]);
  const ligneVisible = f >= T.slideDebut - 4 && f <= T.slideFin;
  const flash = interpolate(f, [T.slideFin - 8, T.slideFin - 2, T.slideFin + 14], [0, 0.55, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  /* ---------- Textes géants en fond ---------- */
  const motFond = p < 0.5 ? "AVANT" : "APRÈS";
  const motOpacite =
    kf(f, [[8, 0], [35, 1]]) *
    (1 - plein) *
    (1 - eclate) *
    (p > 0.35 && p < 0.65 ? 0.25 : 1);

  /* ---------- Reflet qui balaie la photo (effet tirage brillant) ---------- */
  const reflet = interpolate(f, [20, 95], [-60, 160], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const calques = [
    // Les calques du milieu mélangent progressivement l'avant et l'après
    { src: props.avant, melange: 0, nom: "Photo brute" },
    { src: props.avant, melange: 0.35, nom: "Lumière" },
    { src: props.avant, melange: 0.7, nom: "Couleurs" },
    { src: props.apres, melange: 0, nom: "Final" },
  ];
  const ESPACE = cardW * 0.15;

  return (
    <AbsoluteFill style={{ backgroundColor: "#07070a", fontFamily: "Inter, sans-serif", overflow: "hidden" }}>
      {/* Fond : la photo finale très floutée, pour l'ambiance colorée */}
      <AbsoluteFill style={{ opacity: interpolate(p, [0, 1], [0.35, 0.6]) }}>
        <Img
          src={staticFile(props.avant)}
          style={{ ...cover, filter: "blur(80px) saturate(1.3)", transform: "scale(1.4)", opacity: 1 - p }}
        />
        <Img
          src={staticFile(props.apres)}
          style={{ ...cover, filter: "blur(80px) saturate(1.4)", transform: "scale(1.4)", opacity: p }}
        />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 0%, rgba(0,0,0,0.75) 75%)" }} />

      {/* Mot géant en contour */}
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", opacity: motOpacite }}>
        <div
          style={{
            fontSize: W * 0.215,
            fontWeight: 900,
            letterSpacing: -W * 0.006,
            color: "transparent",
            WebkitTextStroke: "3px rgba(255,255,255,0.28)",
            transform: `translateY(${-H * 0.33}px) translateX(${interpolate(f, [0, T.slideFin], [40, -40])}px)`,
            whiteSpace: "nowrap",
          }}
        >
          {motFond}
        </div>
      </AbsoluteFill>

      {/* Scène 3D */}
      <AbsoluteFill style={{ perspective: 1800, perspectiveOrigin: "50% 45%" }}>
        <div
          style={{
            position: "absolute",
            left: (W - cardW) / 2,
            top: (H - cardH) / 2 - (vertical ? H * 0.02 : 0) * (1 - plein),
            width: cardW,
            height: cardH,
            transformStyle: "preserve-3d",
            transform: `translateY(${plein * decalFinal}px) translateX(${eclate * W * (props.afficherReglages ? 0.07 : 0)}px) translateY(${posY}px) translateZ(${posZ}px) rotateX(${rotX}deg) rotateY(${rotY}deg) rotateZ(${rotZ}deg) scale(${echelle})`,
          }}
        >
          {/* Ombre portée */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              borderRadius: rayon,
              transform: `translateZ(-2px)`,
              boxShadow: `0 ${60 + eclate * 40}px 120px rgba(0,0,0,${0.7 * (1 - plein)})`,
            }}
          />
          {calques.map((c, i) => {
            const estDessus = i === 3;
            const estDessous = i === 0;
            const opacite = estDessus || estDessous ? 1 : eclate;
            const clip = estDessus ? `inset(0 ${(1 - p) * 100}% 0 0 round ${rayon}px)` : undefined;
            return (
              <div
                key={i}
                style={{
                  position: "absolute",
                  inset: 0,
                  transformStyle: "preserve-3d",
                  transform: `translateZ(${i * ESPACE * ecart}px)`,
                  opacity: opacite,
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    borderRadius: rayon,
                    overflow: "hidden",
                    clipPath: clip,
                    outline: eclate > 0.01 ? `2px solid rgba(255,255,255,${0.35 * eclate})` : undefined,
                    boxShadow: eclate > 0.01 ? `0 30px 60px rgba(0,0,0,${0.45 * eclate})` : undefined,
                  }}
                >
                  <Img src={staticFile(c.src)} style={cover} />
                  {c.melange > 0 && <Img src={staticFile(props.apres)} style={{ ...cover, opacity: c.melange }} />}
                </div>
                {/* Étiquette du calque, posée dans l'espace 3D */}
                <div
                  style={{
                    position: "absolute",
                    right: cardW + 30,
                    top: cardH * 0.5 - 30,
                    flexDirection: "row-reverse",
                    opacity: props.afficherReglages ? ecart : 0,
                    color: "white",
                    fontSize: cardW * 0.09,
                    fontWeight: 800,
                    whiteSpace: "nowrap",
                    display: "flex",
                    alignItems: "center",
                    gap: 18,
                    textShadow: "0 4px 20px rgba(0,0,0,0.6)",
                  }}
                >
                  <span style={{ width: 60, height: 3, background: "rgba(255,255,255,0.7)" }} />
                  {c.nom}
                </div>
              </div>
            );
          })}

          {/* Reflet brillant pendant l'intro */}
          {f < 100 && (
            <div
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: rayon,
                overflow: "hidden",
                transform: `translateZ(${3 * ESPACE * ecart + 1}px)`,
                pointerEvents: "none",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  top: "-50%",
                  left: `${reflet}%`,
                  width: "35%",
                  height: "200%",
                  transform: "rotate(18deg)",
                  background: "linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.22) 50%, rgba(255,255,255,0) 100%)",
                }}
              />
            </div>
          )}

          {/* Infos de la photo brute */}
          <Badge
            texte={props.infoBrute}
            style={{ left: 28, bottom: 28 }}
            opacite={kf(f, [[45, 0], [65, 1], [T.slideDebut, 1], [T.slideDebut + 10, 0]])}
            taille={cardW * 0.034}
          />

          {/* Étiquettes AVANT / APRÈS et ligne de balayage */}
          {ligneVisible && (
            <>
              <Etiquette texte="APRÈS" style={{ left: 28, top: 28 }} opacite={interpolate(p, [0.08, 0.2], [0, 1], clamp)} taille={cardW * 0.042} />
              <Etiquette texte="AVANT" style={{ right: 28, top: 28 }} opacite={interpolate(p, [0.8, 0.92], [1, 0], clamp)} taille={cardW * 0.042} />
              <div
                style={{
                  position: "absolute",
                  top: -cardH * 0.04,
                  bottom: -cardH * 0.04,
                  left: `${p * 100}%`,
                  width: 4,
                  marginLeft: -2,
                  background: "white",
                  boxShadow: "0 0 18px 4px rgba(255,255,255,0.8), 0 0 60px 14px rgba(255,190,120,0.55)",
                  transform: "translateZ(2px)",
                  opacity: interpolate(f, [T.slideDebut - 4, T.slideDebut + 4, T.slideFin - 10, T.slideFin], [0, 1, 1, 0], clamp),
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    top: "50%",
                    left: "50%",
                    width: cardW * 0.12,
                    height: cardW * 0.12,
                    marginLeft: -cardW * 0.06,
                    marginTop: -cardW * 0.06,
                    borderRadius: "50%",
                    background: "rgba(255,255,255,0.18)",
                    border: "3px solid white",
                    backdropFilter: "blur(10px)",
                    display: "flex",
                    justifyContent: "center",
                    alignItems: "center",
                    color: "white",
                    fontSize: cardW * 0.05,
                    fontWeight: 800,
                    letterSpacing: 6,
                  }}
                >
                  ‹›
                </div>
              </div>
            </>
          )}
        </div>
      </AbsoluteFill>

      {/* Flash de révélation */}
      <AbsoluteFill style={{ backgroundColor: "white", opacity: flash, mixBlendMode: "overlay" }} />

      {/* Titre en haut */}
      <Titre f={f} W={W} H={H} titre={props.titre} plein={plein} eclate={eclate} />

      {/* Panneau de curseurs façon Lightroom */}
      {props.afficherReglages && <Panneau f={f} W={W} H={H} reglages={props.reglages} eclate={eclate} vertical={vertical} />}

      {/* Plan final */}
      <Final f={f} W={W} H={H} plein={plein} pseudo={props.pseudo} avant={props.avant} />

      <Grain f={f} />
    </AbsoluteFill>
  );
};

/* ------------------------------------------------------------------ */

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const cover: React.CSSProperties = { width: "100%", height: "100%", objectFit: "cover", position: "absolute", inset: 0 };

const Etiquette: React.FC<{ texte: string; style: React.CSSProperties; opacite: number; taille: number }> = ({
  texte,
  style,
  opacite,
  taille,
}) => (
  <div
    style={{
      position: "absolute",
      ...style,
      opacity: opacite,
      transform: "translateZ(3px)",
      padding: `${taille * 0.35}px ${taille * 0.7}px`,
      borderRadius: 999,
      background: "rgba(0,0,0,0.45)",
      backdropFilter: "blur(12px)",
      border: "1px solid rgba(255,255,255,0.3)",
      color: "white",
      fontSize: taille,
      fontWeight: 800,
      letterSpacing: taille * 0.15,
    }}
  >
    {texte}
  </div>
);

const Badge: React.FC<{ texte: string; style: React.CSSProperties; opacite: number; taille: number }> = ({
  texte,
  style,
  opacite,
  taille,
}) => (
  <div
    style={{
      position: "absolute",
      ...style,
      opacity: opacite,
      transform: "translateZ(3px)",
      padding: `${taille * 0.45}px ${taille * 0.8}px`,
      borderRadius: 10,
      background: "rgba(0,0,0,0.55)",
      color: "rgba(255,255,255,0.9)",
      fontSize: taille,
      fontWeight: 600,
      fontFamily: "ui-monospace, Menlo, monospace",
      letterSpacing: 1,
      display: "flex",
      alignItems: "center",
      gap: taille * 0.5,
    }}
  >
    <span style={{ width: taille * 0.55, height: taille * 0.55, borderRadius: "50%", background: "#ff4d4d" }} />
    {texte}
  </div>
);

const Titre: React.FC<{ f: number; W: number; H: number; titre: string; plein: number; eclate: number }> = ({
  f,
  W,
  H,
  titre,
  plein,
  eclate,
}) => {
  const entree = kf(f, [[10, 0], [40, 1]]);
  const sortie = 1 - Math.max(plein, eclate);
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: H * 0.07,
        textAlign: "center",
        color: "white",
        opacity: entree * sortie,
        transform: `translateY(${(1 - entree) * 40}px)`,
      }}
    >
      <div style={{ fontSize: W * 0.03, fontWeight: 600, letterSpacing: W * 0.012, opacity: 0.7 }}>AVANT · APRÈS</div>
      <div style={{ fontSize: W * 0.075, fontWeight: 900, letterSpacing: -1, marginTop: 8 }}>{titre}</div>
    </div>
  );
};

const Panneau: React.FC<{
  f: number;
  W: number;
  H: number;
  reglages: Reglage[];
  eclate: number;
  vertical: boolean;
}> = ({ f, W, H, reglages, eclate, vertical }) => {
  if (eclate <= 0.001) return null;
  const largeur = W * 0.84;
  const taille = W * (vertical ? 0.03 : 0.026);
  return (
    <div
      style={{
        position: "absolute",
        left: (W - largeur) / 2,
        width: largeur,
        bottom: H * (vertical ? 0.06 : 0.03),
        opacity: eclate,
        transform: `translateY(${(1 - eclate) * 80}px)`,
        padding: taille * 1.1,
        borderRadius: 28,
        background: "rgba(20,20,24,0.62)",
        backdropFilter: "blur(24px)",
        border: "1px solid rgba(255,255,255,0.14)",
        color: "white",
        display: "flex",
        flexDirection: "column",
        gap: taille * (vertical ? 0.75 : 0.45),
      }}
    >
      {reglages.map((r, i) => {
        const debut = T.eclateDebut + 25 + i * 7;
        const v = kf(f, [[debut, r.de], [debut + 35, r.a]], Easing.out(Easing.cubic));
        const pos = (v - r.min) / (r.max - r.min);
        const zero = (0 - r.min) / (r.max - r.min);
        const affiche = Math.abs(r.max) <= 5 ? (v >= 0 ? "+" : "") + v.toFixed(2) : (v >= 0 ? "+" : "") + Math.round(v);
        return (
          <div key={r.label} style={{ display: "flex", alignItems: "center", gap: taille }}>
            <div style={{ width: "34%", fontSize: taille, fontWeight: 600, opacity: 0.85 }}>{r.label}</div>
            <div style={{ flex: 1, position: "relative", height: 4, background: "rgba(255,255,255,0.18)", borderRadius: 2 }}>
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  height: 4,
                  left: `${Math.min(pos, zero) * 100}%`,
                  width: `${Math.abs(pos - zero) * 100}%`,
                  background: "linear-gradient(90deg, #ffb36b, #ff6b9a)",
                  borderRadius: 2,
                }}
              />
              <div
                style={{
                  position: "absolute",
                  top: -taille * 0.32,
                  left: `${pos * 100}%`,
                  width: taille * 0.75,
                  height: taille * 0.75,
                  marginLeft: -taille * 0.375,
                  marginTop: 2 - taille * 0.05,
                  borderRadius: "50%",
                  background: "white",
                  boxShadow: "0 2px 8px rgba(0,0,0,0.5)",
                }}
              />
            </div>
            <div style={{ width: "14%", textAlign: "right", fontSize: taille, fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
              {affiche}
            </div>
          </div>
        );
      })}
    </div>
  );
};

const Final: React.FC<{ f: number; W: number; H: number; plein: number; pseudo: string; avant: string }> = ({
  f,
  W,
  H,
  plein,
  pseudo,
  avant,
}) => {
  if (plein <= 0.001) return null;
  const texte = kf(f, [[T.finalDebut + 20, 0], [T.finalDebut + 45, 1]]);
  const vignette = kf(f, [[T.finalDebut + 40, 0], [T.finalDebut + 65, 1]]);
  const lettres = "APRÈS".split("");
  const vw = W * 0.26;
  return (
    <AbsoluteFill>
      <AbsoluteFill
        style={{
          background: "linear-gradient(180deg, rgba(0,0,0,0) 55%, rgba(0,0,0,0.75) 100%)",
          opacity: plein,
        }}
      />
      {/* Rappel de la photo brute en vignette */}
      <div
        style={{
          position: "absolute",
          top: H * 0.06,
          right: W * 0.06,
          width: vw,
          height: vw * 1.25,
          borderRadius: 18,
          overflow: "hidden",
          border: "3px solid white",
          boxShadow: "0 20px 50px rgba(0,0,0,0.5)",
          opacity: vignette,
          transform: `translateY(${(1 - vignette) * -40}px) rotate(${4 * vignette}deg)`,
        }}
      >
        <Img src={staticFile(avant)} style={cover} />
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            padding: 8,
            textAlign: "center",
            background: "rgba(0,0,0,0.55)",
            color: "white",
            fontSize: W * 0.028,
            fontWeight: 800,
            letterSpacing: 4,
          }}
        >
          AVANT
        </div>
      </div>
      <div style={{ position: "absolute", left: W * 0.07, bottom: H * 0.08, color: "white" }}>
        <div style={{ display: "flex", fontSize: W * 0.2, fontWeight: 900, letterSpacing: -4, lineHeight: 1 }}>
          {lettres.map((l, i) => {
            const t = kf(f, [[T.finalDebut + 18 + i * 3, 0], [T.finalDebut + 38 + i * 3, 1]], Easing.out(Easing.back(1.6)));
            return (
              <span key={i} style={{ display: "inline-block", opacity: t, transform: `translateY(${(1 - t) * 80}px)` }}>
                {l}
              </span>
            );
          })}
        </div>
        <div style={{ fontSize: W * 0.04, fontWeight: 600, marginTop: 14, opacity: texte * 0.9 }}>{pseudo}</div>
      </div>
    </AbsoluteFill>
  );
};

const Grain: React.FC<{ f: number }> = ({ f }) => (
  <AbsoluteFill style={{ opacity: 0.09, mixBlendMode: "overlay", pointerEvents: "none" }}>
    <svg width="100%" height="100%">
      <filter id="grain">
        <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={f % 12} stitchTiles="stitch" />
        <feColorMatrix type="saturate" values="0" />
      </filter>
      <rect width="100%" height="100%" filter="url(#grain)" />
    </svg>
  </AbsoluteFill>
);
