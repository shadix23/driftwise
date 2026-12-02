# AIstartify: Submit startup, step 3/4 (Product, Metrics & Risks)

## Technical Approach * (max 400)
Four parts. Our own U-Net (MobileNetV3, 0.94M parameters) segments weeds on drone photos right in the browser. A vision-language model describes plant symptoms in plain words. A particle model releases 2,400 droplets into wind, gusts and release height and shows where they settle. An optimizer then moves release points upwind and keeps hives inside a 30 m buffer.

## AI Usage *
Yes

## AI Usage: description (max 400)
Computer vision finds suspicious spots: our segmentation network is trained on 201 labelled drone images (CoFly-WeedDB) and runs offline through onnxruntime-web. A vision-language model (Qwen on Groq) explains what looks wrong with the plants. The drift model and optimizer are physics plus search, not a black box, so every release point can be explained to the farmer.

## Tech Stack * (max 300)
TypeScript, React 19, Vite, Tailwind, Three.js (react-three-fiber), onnxruntime-web for in-browser inference, PyTorch for training, Vercel serverless functions, Groq API, Open-Meteo weather forecast. Exports KML, GeoJSON and CSV missions.

## Scalability Risks (optional, max 350)
The weed model is trained on one cotton field in Greece; it needs local labelled images of sunflower and orchards. Drone droplet spectra differ by sprayer model, so drift needs field calibration with water-sensitive paper. The free VLM quota is small, so demo scenes use cached answers and we will move to a paid tier at scale.

## Integration Dependencies (optional, max 350)
Weather: Open-Meteo forecast API. Plant explanations: Groq API. Drone side: missions export as KML, GeoJSON and CSV; direct upload into DJI Agras and XAG apps depends on their mission formats and SDK access, which we plan to add during the pilot.

## Platform Artifacts *
https://driftwise.vercel.app
https://github.com/shadix23/driftwise

## Early Evidence * (max 500)
Working prototype online with a field mode and a greenhouse mode. On drone images the model never saw, our weed network reaches IoU 0.28 against 0.05 for a colour-based method. The drift physics was checked against the EU JKI / Rautmann reference curves: at 4 m/s, 8 of 9 points fall within a factor of 2. On a demo field the plan uses 12.6 L instead of 101 L. Independent trials of spot spraying saved 43-59% of herbicide (UAEX, 2025).

## Validation Method *
(отметь только то, что реально делали; см. заметку)

## KPI Metrics (optional, max 300)
Litres of chemical per hectare against blanket spraying; share of hotspots that received a dose; drift deposit measured on hive-side cards; hectares planned per month; missions per operator per season.

## Retention Signal (optional, max 300)
Spraying repeats 2-4 times a season on the same fields, so an operator who plans one mission comes back for the next treatment. Each field keeps its hotspot history, hive locations and treatment log, which the beekeeper also reads.

## CAC Assumption (optional)
$150

## Revenue Confirmation (optional)
не отмечать
