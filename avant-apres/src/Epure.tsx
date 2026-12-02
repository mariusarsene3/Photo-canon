import "@fontsource/inter/300.css";
import "@fontsource/inter/500.css";
import React from "react";
import { AbsoluteFill, Easing, Img, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";

/**
 * Version épurée : fond sobre, la photo, un balayage net entre l'avant et l'après.
 * Pas de 3D, pas de flash, pas de calques.
 */
export type EpureProps = {
  avant: string;
  apres: string;
  /** Largeur / hauteur des photos */
  ratio: number;
  /** Affiché en bas, discret (laisser vide pour ne rien afficher) */
  pseudo: string;
};

export const EPURE_DURATION = 300; // 10 s à 30 images/s

const ease = Easing.bezier(0.45, 0, 0.2, 1);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const kf = (f: number, pts: [number, number][]) =>
  interpolate(
    f,
    pts.map((p) => p[0]),
    pts.map((p) => p[1]),
    { ...clamp, easing: ease },
  );

export const Epure: React.FC<EpureProps> = ({ avant, apres, ratio, pseudo }) => {
  const f = useCurrentFrame();
  const { width: W, height: H } = useVideoConfig();

  const marge = W * 0.07;
  const photoW = Math.min(W - marge * 2, H * 0.62 * ratio);
  const photoH = photoW / ratio;
  const left = (W - photoW) / 2;
  const top = (H - photoH) / 2 - H * 0.02;

  // Position de la ligne (0 = tout avant, 1 = tout après)
  const p = kf(f, [
    [70, 0],
    [125, 1],
    [165, 1],
    [195, 0.5],
    [245, 0.5],
    [275, 1],
  ]);
  const ligne = interpolate(f, [62, 72, 270, 280], [0, 1, 1, 0], clamp);

  const entree = kf(f, [
    [0, 0],
    [24, 1],
  ]);
  const sortie = kf(f, [
    [285, 1],
    [300, 0],
  ]);
  const zoom = interpolate(f, [0, EPURE_DURATION], [1.0, 1.035]);

  const texte = W * 0.026;
  const labelAvant = interpolate(p, [0.75, 0.95], [1, 0], clamp);
  const labelApres = interpolate(p, [0.05, 0.25], [0, 1], clamp);

  return (
    <AbsoluteFill style={{ backgroundColor: "#0d0d0d", fontFamily: "Inter, sans-serif", opacity: sortie }}>
      <div
        style={{
          position: "absolute",
          left,
          top,
          width: photoW,
          height: photoH,
          overflow: "hidden",
          borderRadius: 3,
          opacity: entree,
          transform: `translateY(${(1 - entree) * 14}px)`,
        }}
      >
        <Img src={staticFile(avant)} style={{ ...cover, transform: `scale(${zoom})` }} />
        <div style={{ ...cover, clipPath: `inset(0 ${(1 - p) * 100}% 0 0)` }}>
          <Img src={staticFile(apres)} style={{ ...cover, transform: `scale(${zoom})` }} />
        </div>
        <div
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: `${p * 100}%`,
            width: 2,
            marginLeft: -1,
            background: "rgba(255,255,255,0.9)",
            opacity: ligne,
          }}
        />
      </div>

      {/* Légendes sous la photo */}
      <div
        style={{
          position: "absolute",
          left,
          width: photoW,
          top: top + photoH + texte * 1.4,
          display: "flex",
          justifyContent: "space-between",
          color: "white",
          fontSize: texte,
          fontWeight: 300,
          letterSpacing: texte * 0.32,
          opacity: entree,
        }}
      >
        <span style={{ opacity: 0.35 + 0.65 * labelApres }}>APRÈS</span>
        <span style={{ opacity: 0.35 + 0.65 * labelAvant }}>AVANT</span>
      </div>

      {pseudo ? (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: H * 0.07,
            textAlign: "center",
            color: "rgba(255,255,255,0.6)",
            fontSize: texte * 0.95,
            fontWeight: 500,
            letterSpacing: texte * 0.12,
            opacity: entree,
          }}
        >
          {pseudo}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

const cover: React.CSSProperties = { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" };
