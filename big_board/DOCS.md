# Big Board

## Getting started

Start the add-on and open it from the sidebar. With no settings at all it uses your Home Assistant home location, finds the nearest airport and shows Home, Planes, METARs, Delays, Space and Radar.

To show it on a TV, open `http://<your Home Assistant address>:8787` in the TV's browser. Each screen also has its own address, such as `http://<address>:8787/?screen=planes`, which holds that screen without rotating.

On a computer, phone or tablet, tap or click a page's name in the top bar to go straight to it.

On a tablet or phone, the **Main**, **Weather** and **Sports** buttons under the board switch channels, and **Pause** beside them holds the page that is up until you tap **Resume** or pick a channel. They are there from the start when you open Big Board through Home Assistant, and appear at the first touch when you open its own address. A TV doesn't show them.

### Remote control and keyboard

The board has three channels: **Main**, **Weather** and **Sports**. These keys work on a keyboard, and are meant to match the buttons on a Fire TV or similar remote:

- **Left and right:** change pages within the channel.
- **Up or down:** open the menu. In the menu, left and right pick the channel, up and down pick the page, and Select goes there. Back closes it. Left alone for a few seconds, it goes to the page you moved to.
- **Select, Enter, Space or Play/Pause:** pause on a page, or carry on.
- **Back or Escape:** return to Main.
- **T** on a keyboard tries the next theme on that screen. Once a theme is saved in settings, the board goes back to it when the page reloads.

The settings page picks the channel the board starts on. To start one screen somewhere else, add `?channel=main`, `?channel=weather` or `?channel=sports` to its address. New-plane alerts only take over the Main channel.

## Settings

The easiest way to set up the board is its own settings page. Open Big Board **from the Home Assistant sidebar** and choose **Settings** at the bottom left. You can search for teams, towns, tide stations and time zones instead of looking up codes, and the board on your TV updates itself a few seconds after you save.

The page only opens through the sidebar, so your Home Assistant login protects it. The address on port 8787 has no login, so it shows the board but refuses settings. Saved keys and private calendar links are never shown again.

What you save there is kept in this add-on's folder, is included in backups, and wins over the Configuration tab. Everything on the Configuration tab can be set there too. The tab still works for anything you haven't changed on the settings page, and is described below. A copy of it is kept in `configuration-tab.json` in the same folder.

Everything is optional. Leave a field blank to use the automatic choice.

### Theme

On the settings page only. Pick Navy, Sectional, Almanac, E-ink, Split-flap or Christmas from their pictures, and every screen changes when you save. The Christmas lights and snow each have their own switch. To give one screen a different theme, add `?theme=` and `dark` (Navy), `sectional`, `almanac`, `eink`, `splitflap` or `christmas` to its address.

### Where and when

- **Home name, latitude, longitude:** taken from Home Assistant if blank.
- **Airport:** the four-letter code of the airport whose report you want (KDEN, KSFO). Blank picks the nearest one with a weather station.
- **Default seconds per screen:** how long each screen shows. Home gets twice this unless you set it below.
- **Screen times:** a list of screens with their own time in seconds. Set a screen to `0` to take it out of the rotation. Screens are `home`, `planes`, `metars`, `delays`, `space`, `radar`, `tides`, `today`, `month`, `wind`, `water`, `snow`, `snow_watch` (the snow places you watch, when they have their own page), `live` (games on now), `overview` (your top team), `watchlist` (the other teams you follow), `season` (the main team's sports in season), `game` (full stats for the latest game) and `sports` (the older names `water_wind` and `lake` still work for Wind and Water). For example:

  ```yaml
  - screen: home
    seconds: 120
  - screen: radar
    seconds: 20
  - screen: metars
    seconds: 0
  ```

- **METARs map:** `chart` (the default: light, in the style of an aeronautical chart) or `satellite`.
- **World clock:** extra clocks under the date, each with a name and a time zone name such as `Europe/London`. The board shows the name as three letters (LON); type a three-letter name to choose your own.

### Your weather station (Davis WeatherLink)

On weatherlink.com, go to Account, then **Generate v2 Key**. Paste the API key and API secret here. This adds your station's readings to Home, and adds the Today, Month, Wind and Water screens. History back to when your station was registered is filled in gradually in the background. Your plan must allow historic data (Pro or Pro+) for the Month screen to reach past today. Current readings are checked every 30 seconds; your plan decides how new they are (every minute on Pro+, 5 minutes on Pro, 15 on Basic).

**Climate records station:** used for "warmer than 65% of December 22s" and record highs and lows. Blank uses your airport.

### Space

Pick your launch sites on the settings page. Launches from them lead the Space page and are followed every few minutes in their last hour; the rest are read once an hour. Station and satellite passes are worked out on your own machine for your home location, so it isn't sent to anyone for this.

### Planes

- **ADS-B receiver:** if you run your own receiver (PiAware, readsb, tar1090, ultrafeeder), the address of its `aircraft.json`, such as `http://192.168.1.50:8080/data/aircraft.json`. It is tried first, and read every second while a screen is open. If it stops answering for 5 seconds, the public networks take over at their own slower pace until it is back.
- **Use public plane networks:** on by default. Planes come from adsb.fi, or adsb.lol if adsb.fi doesn't answer. adsb.fi is read every 5 seconds while a screen is open, however many screens there are; adsb.lol allows 500 requests a day, so it is read every 30 seconds or less often. The settings page shows how many requests were made. Personal use only.
- **Alert ring:** a plane entering this many miles takes over the screen.
- **Plane alert seconds:** how long that screen stays up. Default 20; `0` turns the takeover off (planes still show on the maps).
- **Planes to call out**, **Favorite jets**, **What counts as rare** and **How far the Planes page shows** are on the settings page. Search by name (Warthog, 747) to add an aircraft type; a tail number or the start of a callsign works too.
- **Labels on the Planes page:** planes inside the alert ring, and any military, emergency, rare, favorite-jet or own-list plane, have a label on the map. The others are arrows only, circled if they are a heavy jet or helicopter you call out.
- **Routes:** airline flights show their origin and destination, looked up by callsign in the Virtual Radar Server project's route list, which adsb.lol and feeders' own maps use too (free, no key, updated nightly, read from GitHub). A flight missing there, or whose listed route doesn't fit, is looked up at adsbdb.com. Lists can be out of date, so a route is hidden unless the plane is on the way between the two airports and heading the right way. When a flight number goes out and back, the leg being flown is shown. Private planes show none.

### Tides

**Tide stations:** NOAA station numbers from tidesandcurrents.noaa.gov (find a station on the map, and the number is in its page address). Write a station as `8518750 The Battery` to choose the name shown. The map frames itself around your stations. Stations with a live gauge also show how far the water is above or below prediction.

**Home tide station:** the one shown on the home screen. Blank picks the nearest.

**Flow:** each station shows how fast the water is rising or falling. Drifting water across the map shows the big picture, worked out from the predictions: water heads toward stations that are rising and away from ones that are falling, the nearest counting most. It is an illustration, not a measured current. Arrows on the map show NOAA's predicted current at inlets and passes, teal coming in and orange going out, longer and faster the stronger it runs. Up to six passes inside the map are picked automatically; list **Tidal current stations** (such as `ACT8716`) to choose them yourself.

### Lake or river

On the settings page, search by the name of the lake, or by a town or address to see the gauges around it, lakes first. On the Configuration tab, **Gauge** is the code from water.noaa.gov, such as `PTTP1`. Give it a name to show. Rain comes from your Davis station once it has a week of history, otherwise from your airport.

**Second lake:** optional, the gauge of a lake close by. It is drawn over the first, shifted by the gap the two usually keep over a year, because two lakes rarely sit at the same height. The lines part when one lake rises or falls more than the other. The numbers in its color on the right are its own real level, and both lakes' current levels are named at the end of their lines. On the week's chart both lines start from the same point, so you can see how far each has moved since, with the total at the end of each line. A small chart at the bottom right shows how many feet higher the first lake stood over the year (a minus means it was the lower one). If the first gauge goes 6 hours without a reading, the second line carries on from where it stopped, and the page shows when it last reported and how far the second lake has moved since. Once it reports again, the week's chart sketches the missing part as a dotted line: the second lake's rise and fall, stretched to meet the readings on both sides. Those days are marked ~ and don't count in the averages. The Home screen's lake chart shows only the first lake. Pick one that rises and falls with yours.

### Sports

- **Team calendar feed:** many schools' athletics sites publish one at `https://<site>/calendar.ashx/calendar.rss` (for example `https://seminoles.com/calendar.ashx/calendar.rss`). Open that address in a browser first to check it exists.
- **Sports you follow:** names exactly as the calendar lists them, such as `Football` or `Men's Basketball`. They are highlighted.
- **Screen label** and **Team colour:** what the screen is called in the top bar, and the colour of its panel and HOME tags.
- **ESPN team ID:** the number in the team's ESPN address (`espn.com/college-football/team/_/id/52/...` is 52). Adds live scores for football, basketball, baseball, softball, soccer and volleyball.
- **Home city:** games played here are marked HOME. Blank works it out from the calendar.

With an ESPN team ID, a score ticker runs along the bottom of every screen during a live game, and the sports screen shows a box score: line score, win probability, leaders and team stats. Between games it shows the last result. To preview the ticker without a game on, choose **See the ticker with a pretend game** under Teams on the settings page, or open the board with `?mock=live` (or `?mock=live2` for two games) at the end of its address.

**The Sports channel** has its own pages. **Live** shows every game being played right now, grouped by sport, with a badge in the league's color on each. It covers the leagues picked under **Scoreboards** on the settings page, plus your teams' games in any other league. When there is room, games starting in the next hour are under a line below them. It is there only while games are on or about to start. If you follow any teams it also takes a turn on the Main channel, unless you untick **Sports live now** under Pages on the settings page. **The overview** is your top team's, named after it (such as **FSU overview**), with a card for each of its sports you follow: live score, last result, next game and overall record. Once conference games begin, the conference record is beside the overall one (its division record, for most professional teams). **Watch list** has the same cards for every other team you follow. If your teams are all of one kind, or you have no top team, they share a single page. Both pages also take a turn on the Main channel, unless you untick them under Pages on the settings page. Pick the top team at the start of Teams there. **A page for each sport in season** comes after the overview, for the main team in the sports you follow: the schedule, season stats with their national rank, leaders and the conference table. In the schedule, `#` before an opponent is its national rank on the day of the game, or its rank now for a game still to come; for past games its rank now follows in parentheses, or `NR` if it isn't ranked now. A page appears two weeks before the first game and goes ten days after the last. A stat's leader must have played half the team's games, and for a shooting percentage must take enough shots. These pages also take a turn on the Main channel, unless you untick them under Pages. The game page has the full team and player stats for the game that is on, or the latest one. It takes a turn on the Main channel too, during a game and for ten days after, unless you untick **game stats** under Pages. For basketball it leads with the four factors: effective field goal percentage (a made three counts as one and a half), turnovers per 100 possessions, the share of its own misses a team rebounded, and free throws tried per 100 shots. The number of turnovers and offensive rebounds is beside each rate. Below them are points per 100 possessions, shooting as made-tried with the percentage beside it, and assists with the share of made shots they led to. Possessions are counted from the play-by-play for college games, and estimated from the box score otherwise or when plays are missing. Basketball players are listed by minutes played, with the starters in bold. Then come scoreboards for the leagues you choose. Pick teams and scoreboards on the settings page. Some college sports only have scores, not full stats.

### Snow

On the settings page only. Under **Ski trips**, pick the ski areas you are going to, from about a hundred in the US, Canada, Japan and Europe, with dates if you like. Under **Places to watch**, pick up to eight places to follow all winter: any of those ski areas, or a town or mountain anywhere. The Snow page is then on the board from November through April (and in the 30 days before a dated trip outside those months). It shows:

- **Your ski areas**, up to four at once, soonest first: the snow on the ground, what fell in the last 24 hours, and a chart of each day's snow: the past 7 days in gray, then a line, then 15 days of forecast from today on, with your days marked. Over it are the totals for the past and next 7 days; ≈ marks an estimated one. A place leaves the page when its trip is over. In the western US the depth is measured at the USDA SNOTEL station that fits best, within 15 miles and 2,000 feet of height, and the page names it. Banff Sunshine, Lake Louise and Mt. Norquay use the resort's own report when it can be read, with open lifts and runs. Those reports give a 7-day total rather than each day, so it is drawn as one wide block until the board has collected the days one by one. Anywhere else there is no depth, and the past days are the forecast model's own estimate, drawn as dashed outlines. It can be well under what fell.
- **Places you watch**, in the rows your trips leave free. When they don't all fit there, they get a second page, **Snow watch**, each with its snow on the ground where it is measured, the past and next 7 days, and the same chart. A place you have a trip to shows with the trip until it is over.
- **Most on the way:** the listed ski areas with the most snow forecast for the next 7 days.
- **Most new snow** and **Deepest in the US:** measured at about 900 SNOTEL stations in the western US and Alaska. New snow adds up each day's rise in depth, so it reads a little low when snow settles.

Forecasts come from Open-Meteo (free for personal use, no key), using the European model, for a height partway up each mountain. All of it is refreshed every 3 hours, and your places' own depth every half hour.

### Elsewhere and trips

- **Elsewhere:** places to show the weather for at the bottom right of Home: the temperature now, the sky, and today's high, low and chance of rain. It has room for five. With none, the local radar is there. On the settings page, search for a town or type a street address (number, street and town); on the Configuration tab, give a name, latitude and longitude. What you type is sent to Open-Meteo (towns) and the US Census Bureau (addresses), neither of which needs a key. An address goes on the board as its town unless you type another name. A place far above or below its nearest weather station (a mountain town) shows the forecast temperature for the place, marked ≈.
- **Calendars for trips:** events in the next 30 days with a location more than 50 miles from home show in **Where you're headed**, the middle of Home's bottom row: the weather there now and the forecast for each day of the stay. The forecast reaches about a week ahead; days past that show what is usual for the date until it does. The next two trips get their days (up to seven each), and later ones are named with their dates. With no calendars, your airport's report is there. Only the place and dates are shown, never the event's title. Online-meeting links are ignored. Each entry is either:
  - a Home Assistant calendar, such as `calendar.personal`. Add your Google accounts under Settings, Devices & services, **Google Calendar** first (once per account), then list each calendar here.
  - a private iCal address. In Google Calendar on the web, open the calendar's Settings, then **Secret address in iCal format**. Anyone with this address can read the calendar, so keep it private. The address in your browser and the embed or share links open a web page and don't work.

  Under each calendar, the settings page lists the trips it put on the board and any location it couldn't find. A town and state in the event's location works best.

  Places are looked up with OpenStreetMap once and remembered in `geocode.json`. Forecasts are for US places.

## Files and history

Station history, lake history, climate records and tide station details are kept in this add-on's folder, `/addon_configs/<id>_big_board/`, which survives updates and is included in Home Assistant backups. You can reach it with the Samba share or Terminal & SSH add-ons.

A `config.json` placed in that folder is read too, for anyone moving from running Big Board on its own. Settings on the Configuration tab win over it.

## When something is blank

Every feed is fetched independently, so one source being down only blanks its own tile, and it is tried again within seconds, then less and less often, up to every 5 minutes. The radar pages and the Weather channel's radar loop each fall back through three sources by themselves, and the plane feed falls back from your receiver to the public networks. The add-on's **Log** tab says which source answered and which didn't.
