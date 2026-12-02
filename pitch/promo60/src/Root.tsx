import { Composition, Still } from 'remotion'
import { Promo60, TOTAL_FRAMES, FPS } from './Promo60'
export const Root = () => (<>
  <Composition id="Promo60" component={Promo60} durationInFrames={TOTAL_FRAMES} fps={FPS} width={1920} height={1080} />
</>)
