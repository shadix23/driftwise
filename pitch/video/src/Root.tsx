import { Composition } from 'remotion'
import { Pitch, TOTAL, FPS } from './Pitch'
export const Root = () => (
  <Composition id="Pitch" component={Pitch} durationInFrames={Math.round(TOTAL * FPS)} fps={FPS} width={1920} height={1080} />
)
