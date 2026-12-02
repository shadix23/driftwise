# AIstartify: Submit startup, step 1/4 (Identification & Hook)

## Abstract (max 300, Latin only)
DriftWise plans spraying missions for agricultural drones. It finds diseased spots on a field photo, simulates where the wind will carry the spray, and moves the release points upwind so the chemical lands on the hotspots and stays away from beehives. Demo sunflower field: 12.6 L instead of 101 L.

## Project Description (max 3000)
DriftWise is a planning tool for farmers and drone operators who spray crops and want to keep nearby bees alive.

Most fields are still sprayed end to end, just in case. A large share of the chemical lands on healthy plants, soil and water, and wind pushes the cloud onto flowering crops and apiaries next door. The farmer pays for chemicals that did nothing, and the beekeeper loses colonies the crop needs for pollination.

Here is what DriftWise does with one field photo:
1. Computer vision in the browser marks suspicious spots. Our own neural network marks weeds; on drone images it never saw, it scores IoU 0.28, against 0.05 for a colour-based method.
2. A vision-language model describes in plain words what is wrong with the plants. An agronomist confirms the hotspots.
3. A particle model releases 2,400 droplets into the current wind, gusts, release height and droplet size, and shows where they settle.
4. The optimizer places release points upwind of each hotspot, so the wind carries the chemical onto the target. Hives, water and houses get buffer zones.
5. From the forecast it picks an evening window when bees are in the hives and the wind is 1.3-4.5 m/s.
6. The operator downloads a mission file for the drone (KML, GeoJSON or CSV) and a log for the beekeeper.

On a demo sunflower field of 11.8 ha the model gives 12.6 L of solution instead of 101 L for blanket spraying. 94% of the hotspots get a dose; spraying straight above each hotspot without wind correction covers 83%. The bee risk score drops from 35 to 2. In independent field trials spot spraying saved 43-59% of herbicide (UAEX, 2025).

Greenhouses get their own mode. There is no wind indoors, but fans and vents move the mist, and bumblebees pollinate the tomatoes. DriftWise plans treatment row by row, says when to close the hives and when to ventilate, and gives temperature, humidity and light targets for flowering.

The prototype runs in the browser on laptops and phones: https://driftwise.vercel.app. We plan to charge drone operators and farms about 1,000 KZT per hectare per season; the saved chemical pays for it four to five times over.

## Industry sector (up to 3)
AI, Climate, SaaS

## Market type
B2B

## Customer focus
SMB

## Critical inefficiency (max 600)
Farms spray the whole field because they cannot see where the disease is. Most of the pesticide ends up on healthy plants, soil and water. Wind carries the rest onto flowering crops and apiaries nearby, and beekeepers can rarely prove who poisoned their bees. Pollinators matter here: 35% of global crop production depends on them (FAO/IPBES). Drone operators can get a map of sick spots, but no tool tells them where to release so the wind keeps the cloud off the hives.

## Strategic fix (max 600)
DriftWise works out where to release the spray, given the wind. It detects hotspots on a field photo, simulates how the cloud will drift, and moves each release point upwind so the cloud settles on the target. Hives, water and houses stay outside it. The app also picks an evening window from the forecast, when bees are inside, and exports a mission file the drone can fly (KML, GeoJSON or CSV) together with a log for the beekeeper.

## Unique value proposition (max 500)
We found no other planner that models spray drift and protects pollinators in the same mission. On our demo field, spraying directly over each hotspot covers 83% of them. Correcting for wind covers 94% with the same amount of chemical, and the whole job takes 12.6 L instead of the 101 L of blanket spraying. The vision part works offline in the browser, and the output is a file today's drones can fly.

## Why now? (max 500)
Kazakhstan is buying agro-drones fast. The Ministry of Agriculture went from 7 to 46 spraying drones in a year, and the state refunds 25% of a drone's price. These drones still spray the whole field. Pesticides keep getting more expensive, beekeepers complain more often about poisonings, and vision models are now cheap enough to run in a browser. Planning software can be added to the drones farmers already own.

## Existing alternatives (max 600)
John Deere See & Spray and Bilberry spray individual weeds from tractor booms; neither models drift or accounts for hives. DJI Agras builds prescription maps from NDVI and ignores wind drift and pollinators. Plantix and xarvio diagnose disease from a photo but stop before the spraying plan. Most farmers simply spray the whole field and, at best, phone the beekeeper beforehand. DriftWise plans where to release so the cloud lands on the target and keeps away from the bees.
