import { Composition } from "remotion";
import { AvantApres, DURATION, Props, schemaDefaults } from "./AvantApres";
import { EPURE_DURATION, Epure } from "./Epure";
import { P7_DURATION, PromoP7 } from "./PromoP7";

const retoucheSombre: Props["reglages"] = [
  { label: "Exposition", de: 0, a: -0.9, min: -2, max: 2 },
  { label: "Contraste", de: 0, a: 35, min: -100, max: 100 },
  { label: "Hautes lumières", de: 0, a: -62, min: -100, max: 100 },
  { label: "Ombres", de: 0, a: -38, min: -100, max: 100 },
  { label: "Température", de: 0, a: -24, min: -100, max: 100 },
  { label: "Saturation", de: 0, a: -18, min: -100, max: 100 },
];

const tractions: Props = {
  ...schemaDefaults,
  avant: "avant-tractions.jpg",
  apres: "apres-tractions.jpg",
  ratio: 1125 / 927,
  pseudo: "",
  titre: "Dark gym",
  infoBrute: "PHOTO BRUTE · SANS RETOUCHE",
  reglages: retoucheSombre,
};

const panatta: Props = {
  ...tractions,
  avant: "avant-panatta.jpg",
  apres: "apres-panatta.jpg",
  ratio: 1392 / 1325,
};

const formats = [
  { suffixe: "", width: 1080, height: 1920 }, // Reel / TikTok / Story
  { suffixe: "Feed", width: 1080, height: 1350 }, // post du fil (4:5)
];

export const Root = () => (
  <>
    {formats.map((f) => (
      <Composition key={"demo" + f.suffixe} id={"AvantApres" + f.suffixe} component={AvantApres} durationInFrames={DURATION} fps={30} width={f.width} height={f.height} defaultProps={schemaDefaults} />
    ))}
    {formats.map((f) => (
      <Composition key={"t" + f.suffixe} id={"Tractions3D" + f.suffixe} component={AvantApres} durationInFrames={DURATION} fps={30} width={f.width} height={f.height} defaultProps={tractions} />
    ))}
    {formats.map((f) => (
      <Composition key={"p" + f.suffixe} id={"Panatta3D" + f.suffixe} component={AvantApres} durationInFrames={DURATION} fps={30} width={f.width} height={f.height} defaultProps={panatta} />
    ))}
    {/* Version épurée : sobre, sans effets */}
    {[tractions, panatta].map((photo, i) =>
      formats.map((f) => (
        <Composition
          key={"e" + i + f.suffixe}
          id={(i === 0 ? "Tractions" : "Panatta") + f.suffixe}
          component={Epure}
          durationInFrames={EPURE_DURATION}
          fps={30}
          width={f.width}
          height={f.height}
          defaultProps={{ avant: photo.avant, apres: photo.apres, ratio: photo.ratio, pseudo: photo.pseudo }}
        />
      )),
    )}
    {/* Promo produit P7 MultiPry */}
    {formats.map((f) => (
      <Composition key={"p7" + f.suffixe} id={"PromoP7" + f.suffixe} component={PromoP7} durationInFrames={P7_DURATION} fps={30} width={f.width} height={f.height} />
    ))}
  </>
);
