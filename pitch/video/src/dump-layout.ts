// node: печатает LAYOUT и TOTAL для субтитров (сборка esbuild в build.sh)
import { LAYOUT, TOTAL } from './Pitch'
console.log(JSON.stringify({ total: TOTAL, blocks: LAYOUT }))
