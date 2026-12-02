import { Composition, staticFile } from "remotion";
import { AvantApres, DURATION, schemaDefaults } from "./AvantApres";

export const Root = () => (
  <>
    {/* Reel / TikTok / Story : 1080×1920 */}
    <Composition
      id="AvantApres"
      component={AvantApres}
      durationInFrames={DURATION}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={schemaDefaults}
    />
    {/* Post du fil Instagram : 1080×1350 (4:5) */}
    <Composition
      id="AvantApresFeed"
      component={AvantApres}
      durationInFrames={DURATION}
      fps={30}
      width={1080}
      height={1350}
      defaultProps={schemaDefaults}
    />
  </>
);
