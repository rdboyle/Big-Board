# Big Board

A wall display for a TV or spare screen, running as a Home Assistant add-on. It rotates through full-screen pages: the weather where you are, planes overhead, airport conditions across the country, national radar, tides, a lake or river gauge, your Davis weather station's history and your team's schedule.

It is built to be read from across a room, and it needs nothing on the TV except a web browser.

![Home screen](docs/home.jpg)

| | |
|---|---|
| ![Planes overhead](docs/planes.jpg) | ![Flight conditions at every US airport](docs/metars.jpg) |
| ![Tides](docs/tides.jpg) | ![Team schedule](docs/sports.jpg) |
| ![A month at your weather station](docs/month.jpg) | |

## What it shows

- **Home:** current conditions with how today compares with every year on record, the 7-day forecast, planes overhead, sunrise, sunset and day length with nautical and astronomical dawn and dusk, moon and tide, the weather where your calendar says you're headed, day by day, and at other places you care about.
- **Planes:** a live map of aircraft around you with altitude, speed and climb or descent. A plane entering your alert ring takes over the screen for 20 seconds with an optional chime.
- **METARs:** flight category (VFR, MVFR, IFR, LIFR) at about 2,400 US airports, plus your airport's full report decoded.
- **Delays:** FAA delays and ground stops at the big airports, with the reason and whether it is getting better or worse.
- **Space:** a countdown to the next launch from your chosen sites, what follows it, and when the space station passes over your home.
- **Radar:** the national mosaic, with automatic fallback between three sources.
- **Tides:** NOAA stations you choose on a map that frames itself, with live gauges against predictions (the difference is wind and pressure).
- **Lake:** a lake or river gauge against your rain, with where the level sits over 30 days, 6 months and a year. A second lake close by can be drawn over it on its own scale, with how far apart the two are, and fills in if the first gauge stops reporting.
- **Today, Month, Wind, Water:** your own Davis station through WeatherLink: today against yesterday, 30 days of highs and lows against normal, dew point, wind by hour and by day, wind rose, rain against evaporation and hardest rain. With a lake gauge, Water also shows a year of lake level with rain, and the lake against the water balance.
- **Snow:** in winter, the ski areas you're headed to and places you like to watch, with the snow on the ground and the forecast, and where the most snow is falling.
- **Sports:** every event from a school's athletics calendar in date order, home games marked, the sports you follow highlighted, live scores during games.

It also has a **Weather** channel (regional radar loop, hourly forecast, watches and warnings, the year so far) and a **Sports** channel (every game on right now, your teams at a glance, a season page for each sport your main team is playing, full stats for the latest game, league scoreboards). Press up or down on a TV remote or a keyboard for the menu, and left or right to change pages.

Screens without the settings they need simply don't appear, so a fresh install with no settings at all still gives you Home, Planes, METARs, Delays, Space and Radar for wherever your Home Assistant is.

## Install

1. In Home Assistant go to **Settings → Add-ons → Add-on Store**, open the **⋮** menu, choose **Repositories**, and add:
   `https://github.com/rdboyle/big-board`
2. Find **Big Board** in the store, install it and start it.
3. Open it from the sidebar, or on any device on your network at `http://<your Home Assistant address>:8787`.

On a TV, open that address in the TV's web browser, or a casting or signage app that shows a web page. The page scales itself to fill any 16:9 screen.

To set it up, open Big Board from the sidebar and choose **Settings** at the bottom left. Everything is described in the add-on's **Documentation** tab.

## Requirements and limits

- **United States only for now.** The weather, radar, airport, tide and lake data all come from US government sources.
- Runs on any Home Assistant OS or Supervised install: Raspberry Pi, Home Assistant Green or Yellow, or a PC (arm64, armv7, amd64).
- It can also run on its own on any computer with Node 18 or newer: `cd big_board/app && node server.js`. Personal settings then go in `big_board/app/data/config.json`.

## Data sources

All free, and nothing needs an account except your own WeatherLink station.

| What | From |
|---|---|
| Forecast and current conditions | National Weather Service, api.weather.gov |
| Airport reports (METARs) | aviationweather.gov |
| Airport delays | FAA (nasstatus.faa.gov) |
| Launches | Launch Library 2, by The Space Devs |
| Satellite orbits | CelesTrak, worked out with satellite.js (MIT) |
| Stations near other places | NOAA MADIS |
| Aircraft types | tar1090-db |
| Flight routes | Virtual Radar Server standing-data (GitHub), adsbdb.com as backup |
| Radar | Iowa State Mesonet, NOAA nowCOAST, NOAA/NCEP MRMS (tried in that order) |
| Radar loop | Iowa State Mesonet, NOAA/NCEP MRMS, NOAA nowCOAST (tried in that order) |
| Satellite base maps | NASA GIBS |
| Tides | NOAA CO-OPS (tidesandcurrents.noaa.gov) |
| Lake and river levels | NOAA National Water Prediction Service |
| Lake and river gauge search | Iowa State Mesonet |
| Town and address search | Open-Meteo, US Census Bureau |
| Records and normals | NOAA Regional Climate Centers (ACIS) |
| Planes | your own ADS-B receiver, or the community networks adsb.fi and adsb.lol |
| Your weather station | Davis WeatherLink v2 API (your own key) |
| Team schedules | your school's athletics calendar feed |
| Live scores | ESPN's public scoreboard |

Some of these come with conditions you agree to by using them. adsb.fi's open data is for personal, non-commercial use and asks to be credited (the board names the network on screen). adsb.lol limits each address to 500 requests a day, so Big Board uses it only as a backup. ESPN's scoreboard is unofficial and can change without notice. Please use Big Board for your own home.

## License

MIT. See [LICENSE](LICENSE).
