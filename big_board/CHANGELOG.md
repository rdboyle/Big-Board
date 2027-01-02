# Changelog

## 0.4.25

- With a second lake, the week's chart on the Water page starts both lakes from the same point, on a tighter scale, so you can see how far each has moved since. The total is at the end of each line, and hours the second lake missed are bridged with dots
- The year's lake chart shows the second lake's level now as well, with how many feet apart the two are
- Fixed: in a week when the lake fell, the daily bars ran down over the lines below them

## 0.4.24

- Snow: the total for the past 7 days stands over its part of each chart, across from the next 7 days. ≈ marks a total that is estimated
- Snow: the measured depths could be missing when USDA's station service was slow to answer. The board now waits longer for it

## 0.4.23

- New **Snow** page under Weather, from November through April: the ski areas you pick under Snow in settings, each with the snow on the ground, the last 24 hours and 7 days, and a chart with the past 7 days' snow, a line for now, and 15 days of forecast with your trip's days marked. Beside them are the ski areas with the most snow on the way, and where in the US the most fell this week and the deepest lies
- Places to watch for snow, up to eight, picked under Snow in settings: ski areas, or towns and mountains anywhere. They share the Snow page when there is room beside your trips, and otherwise have a second page, **Snow watch**

## 0.4.22

- The game page, with full team and player stats for the game that is on or the latest one, takes a turn on the Main channel too, after the pages for sports in season. It is there during a game and for ten days after. To leave it out, untick **game stats** (named after your top team) under Pages on the settings page

## 0.4.21

- Home, bottom middle: **Where you're headed** shows the places on your calendars in the next 30 days, with the weather there now and for each day of the stay. Days past the forecast show what is usual for the date until it arrives. The next two trips show their days, and later ones are named with their dates. It says so when a calendar can't be read or a place can't be found
- Home, bottom right: the weather now at up to five places picked under Elsewhere, with today's sky, high, low and chance of rain
- Home no longer has the lake gauge or the upcoming games. The lake is on the Water page, and games are on the sports pages

## 0.4.20

- Forecast: the last of the 7 days no longer loses its low after midnight, and today's high stays up in the evening, on Home and for the places under Elsewhere. A day with only a high or a low has an empty bar, and days that are already over are left out
- The lake chart on Home shows only your first lake, with a scale that fits it. The Water page still has both
- Flight routes come from the list adsb.lol uses, with adsbdb.com as the backup. A flight number that goes out and back shows the leg being flown, and a route is hidden when the plane is off its path or heading the wrong way
- The settings page opens right away. The second lake's note and the split of your teams fill in a moment later
- Basketball game page: each kind of shot has its makes and percentage on one line, which makes room for the four factors, points per 100 possessions, possessions and the share of baskets that were assisted. Players are listed by minutes
- Calendars: the settings page refuses Google Calendar links that open a web page, and says under each calendar which trips it put on the board, which locations it couldn't find, or why it failed. A calendar that fails is tried again after 5 minutes instead of 30

## 0.4.19

- Planes from your own ADS-B receiver refresh every second instead of every 5 (or every 2 with the public networks off). If the receiver stops answering for about 5 seconds, the public networks take over at the pace they had before
- Planes heard only every few seconds move smoothly on the map instead of jumping when they are heard again
- The maps under the planes no longer load again at each refresh

## 0.4.18

- The On now page marks each game's league with a colored badge and edge, live football included, where down and distance used to take the league's place. The TV channel is on live games too
- The On now page shows only the leagues picked under **Scoreboards** on the settings page, plus your teams' games in any other league. It used to show every league Big Board knows

## 0.4.17

- Fixed: sports, or anything else, that failed to load could stay missing for up to 10 minutes unless you refreshed the page, most likely right after an update. Failed reads are now tried again after 5 seconds, then 10, 20 and so on, up to every 5 minutes
- A board opened while Big Board is restarting keeps trying instead of staying blank
- The log says when a feed stops answering and when it is back

## 0.4.16

- Your own station's current readings refresh every 30 seconds instead of every 5 minutes. How new each one is depends on your WeatherLink plan: every minute on Pro+, every 5 minutes on Pro and every 15 on Basic. The forecast and the charts refresh as before
- A humidity or dew point that goes missing for a moment no longer shows as a dash or a break in the line. Home keeps the last one for up to 30 minutes, and the Today chart fills in from that quarter hour's high and low. Longer outages still show as missing

## 0.4.15

- The settings page keeps a **Back to the board** button in view however far down you scroll

## 0.4.14

- Home shows today's sunrise and sunset with a countdown to the next one, nautical and astronomical dawn and dusk, and the length of the day, also as a percentage of the longest day of the year, and how much longer or shorter tomorrow is. A strip of sky marks the time of day from night to night, and a chart shows the day length through the whole year, with its longest and shortest day and today. It shares the top right tile with the moon and tide, and the planes map beside it is narrower to make room
- Sunrise and sunset times are now right to the minute; they could be two minutes off
- On Home's planes map, labels no longer end up under the captions
- The second lake on the Water page has its own scale on the right, so its real level can be read off the chart. The numbers on each side are in the color of their line, on the year's and the week's chart
- With a second lake, the Water page also charts how many feet apart the two have been over the year, beside a narrower water balance, and the panel on the right says how much higher or lower the second one is now
- The rain scale on the year's lake chart counts by 4 inches when 2 would run together

## 0.4.13

- Fixed: a second lake could be missing from the Water page with nothing to say why. When the national water site has no readings for its gauge, they now come from the gauge archive, and the settings page and the log say how the second lake is doing. A lake typed in the search box but not picked from the list is no longer saved without its gauge
- The second lake on the Water page is shifted by the gap the two lakes usually keep over a year, so the lines part when one rises or falls more than the other
- When a lake gauge misses some hours and then reports again, the week's chart sketches the missing part as a dotted line, worked out from the second lake's rise and fall. Those days are marked ~ and don't count in the averages
- Fixed: the rain gauge tipping twice in an instant could show as the hardest rain, such as 82 inches an hour. Rates above 30, the most the gauge is rated for, are left out, and one already saved is cleared
- On the Delays map, labels in a tight cluster stay on their airport's side of it, and the lines to them no longer cross each other
- Text in the boxes beside the Delays map is no longer cut off. Lines that are too long get smaller until they fit, "longest" is now "max", and times on the hour leave out ":00"
- The **Could be next** box on the Delays page is now called **Potential Delays**
- The Planes list shows the full name of the aircraft after its type, in larger letters, and favorite jets are now just called **Favorites**
- When the live games leave room, the Live page also shows games starting in the next hour, under a line, with their time, channel and records. It now comes up in the hour before the first game too, not only once one is on
- The hourly forecast shows the chance of rain above every bar, not every other one

## 0.4.12

- Tablets and phones have a Pause button beside Main, Weather and Sports. It holds the page that is up, like Select or Play/Pause on a remote, and turns into Resume while the board is paused

## 0.4.11

- Fixed: with several screens open, each could ask the plane network at the same moment. adsb.fi allows one request a second, so it refused, and the backup's 500 requests a day were soon gone. All screens now share one read
- When adsb.fi refuses or fails it is tried again after 10 seconds instead of a minute. The backup, adsb.lol, is read every 30 seconds, and less often once half its day is used, so it lasts until its reset. Planes stay on the map for up to 5 minutes when nothing newer can be had, with their age shown
- Settings, under Planes, shows how many requests went to each plane network today and over the last 30 days

## 0.4.10

- The Sports overview is now two pages. Your top team's sports have the overview to themselves, named after the team (such as **FSU overview**), and every other team you follow is on a new **Watch list** page. Both are on the Sports channel and take a turn on Main, and each can be unticked under Pages on the settings page. Pick the top team at the start of Teams on the settings page; it is the same team the score ticker follows. If all your teams are of one kind, they share one page as before
- The extra clocks in the top bar are the same size as the main clock's seconds and AM/PM, and go by three letters (LON for London; type a three-letter name in settings to choose your own), which leaves more room for the page names. College basketball and soccer are shortened to **M Basketball** and **W Basketball** in the page list and on the overview
- A Live page shows every game being played right now, grouped by sport, in all 16 leagues the board knows and not only the ones with a scoreboard page. Cards shrink as more games are on, and teams you follow are outlined. It comes first on the Sports channel and takes a turn on Main, only while games are on. Untick **Sports live now** under Pages on the settings page to keep it off Main
- A full page for each sport your main team has in season: the whole schedule with results and ranked opponents (their rank when you played, and their rank now), season stats with their national rank, the leaders in each stat, and the conference table. It is on the Sports channel and takes a turn on Main, and it comes and goes with the season. Untick **sports in season** under Pages on the settings page to keep it off Main. Season stats and leaders are for football and basketball; other sports show the schedule and the table
- Each card on the Sports overview shows the team's record in its conference beside the overall one once conference games begin, such as "9-3 · 6-2 ACC". Professional teams show the record in their division, such as "9-6 · 3-2 NFC South". ESPN has none for soccer or college baseball, so those cards stay as they were
- Water and Home: the lake's "Inches vs average" now says how far the lake is above or below its own average for the last year, 6 months and 30 days. Each period's average is marked, with the 12-month one running all the way across. Before, every number was measured from the 12-month average
- The METARs page shows what percentage of all the airports is in each flight category, under each count
- On the Delays page, airports that could be next are marked as watch items: a dashed ring around their light on the map, and the same ring in a dashed **Could be next** box that says how likely it is. Delays already happening keep their solid lights
- Everything under **In your sky** on the Space page has a live countdown: days, hours and minutes, then hours, minutes and seconds in the last 24 hours
- The Planes page is less cluttered: only planes inside the alert ring and ones you watch for (your list, rare aircraft, favorite jets, military and emergencies) have a label on the map. The rest are arrows, and the list beside the map still names the nearest

## 0.4.9

- The Weather channel's hourly page is clearly a forecast: a large "Hourly forecast" title that says how far ahead it runs, a time scale that starts at "Now", "Rain odds" instead of "Rain", and "Forecast" in the page list

## 0.4.8

- Tablets and phones have Main, Weather and Sports buttons under the board, so the channels can be reached without a remote or keyboard. TVs look the same as before
- The two bars under the current temperature show the coldest and warmest temperatures for the date at their ends
- Opened at its own address on a tablet or phone, the board now fits the screen instead of running off the edges

## 0.4.7

- The Sports overview, with a card for each team you follow, now takes a turn on the Main channel too. Untick it under Pages on the settings page to leave it out
- Settings has a Theme page: pick from pictures of all six, and the choice goes to every screen. The Christmas lights and snow can each be turned off. A `?theme=` in a screen's address still wins on that screen, and themes chosen before with the T key stay until one is saved
- Everything on the Configuration tab can now be set on the settings page. New there: tidal current stations, places added by their coordinates, your own names for places, clocks and tide stations, and clearing the home location to go back to Home Assistant's
- Weather elsewhere can be searched by street address as well as by town. An address shows as its town on the board, and the name can be changed
- Lakes and rivers can be searched by name, town or address on the settings page, nearest first, instead of looking up a gauge code
- Settings can choose the channel the board starts on
- The ticker's team search covers schools without football, and the ticker can be previewed from the settings page
- When a setting needs fixing at startup, the board leads to its settings page instead of the Configuration tab
- What is on the Configuration tab still works. A copy is now kept with the board's own settings, so the tab can be emptied in a later version without losing anything
- Fixed: with a lake gauge, the year of past levels could fail to load, which left the averages and ranges covering only the last few weeks. It now comes from the same archive as the year chart, and is asked for again every 15 minutes until it arrives

## 0.4.6

- Water: a second lake close by can be drawn over the first, lined up where both last reported. Set its name and gauge under Lake and tides on the settings page
- Water and Home: a lake gauge that stops reporting is no longer shown as current. After 6 hours the page says when it last reported and, with a second lake set, how far that one has moved since
- The Christmas theme has lights along the top, falling snow, a candy cane countdown bar and a new font
- Fixed: a failed internet lookup at startup was shown as a missing setting and left the board waiting 10 minutes. It now says what it is waiting for and tries again within seconds
- Fixed: the bottoms of letters such as g and y were cut off in team names

## 0.4.5

- The Weather channel's radar loop has two backups. When Iowa State isn't answering it comes from NOAA NCEP, then NOAA nowCOAST, says so on the map, and goes back when Iowa State returns. If none answer it says that instead of loading forever
- The main clock is taller: its top lines up with the date, and its bottom with the world clocks

## 0.4.4

- New Space page: a countdown to the next launch from the sites you pick (Cape Canaveral and Starbase to start), with its window, holds and moved liftoff times; what comes after it with days to go; and when the space station or a fresh satellite train can be seen from home
- New Delays page: big airports across the country lit from green to red by their FAA delay, ground stops, the reason, whether it is getting better or worse, and where trouble may come next
- Page names are grouped into categories, with the current category's pages underneath. Tides now comes with the weather pages
- The other cities' times are much larger and level with the main clock
- Planes: the map covers the whole region (75 miles north and south, adjustable). Military, rare, heavy and emergency aircraft, favorite jets and your own list are circled, head the list and get their own alert. All of it is set, with a search of every aircraft type, on the settings page
- Elsewhere: temperatures come from the nearest weather station of any kind at about the same height, not just airports. One more than 10 miles away is marked with an asterisk
- Trips: the calendar is read 30 days ahead, and a trip too far off for a forecast shows what is usual for its dates
- Today: the wind row is gold
- Fixed: a map that failed to load once could stay missing for a month
- Fixed: Home could show an airport weather code such as RA instead of Rain

## 0.4.3

- Fixed: with a WeatherLink station, a day could be saved before it was over, which left a gap on the Today page and rain totals that were too low. The last 30 days are checked once and repaired

## 0.4.2

- New remote controls: left and right change pages in every channel, up or down opens the menu. The menu reads down one column and then the next, holds the page behind it, and always leaves the pages turning
- Team stats are drawn as bars that show who has more; stats where less is better are red and sit at the bottom
- Overview: a large countdown to each team's next game
- Scoreboards: playoff games have a blue background, and long game titles are shortened
- Year: the normal range can be followed through the bars, and the rain total sits with its difference from normal
- Year and Water say whether rain comes from your station or the airport
- A Paused sign beside the timer bar
- Fixed: a dropped connection to WeatherLink stopped history updates until the next day; it now tries again in 15 minutes
- Fixed: the win probability chart could be filled with the wrong team's colour

## 0.4.1

- Right now: the high and the low are both ranked against every year on record, each with its record
- Elsewhere: a longitude typed without its minus sign, or a swapped latitude and longitude, is put right, and a place with no US forecast says to check its coordinates

## 0.4.0

- Channels for a TV remote or keyboard: left and right switch between Main, Weather and Sports, up and down change pages, select pauses, back returns to Main
- Weather channel: a radar loop for your region, hour by hour forecast, watches and warnings, and the year so far against normal
- Sports channel: an overview of the teams you follow, a full-stats page for the current or latest game, and scoreboards for the leagues you pick
- Settings page inside the board, opened from the Home Assistant sidebar: search for teams, towns, tide stations and time zones. The board updates itself when you save. Settings saved there win over the Configuration tab
- Right now: ranks the coming low at night and once the day cools off, and shows both records for the date
- Month: every day shows its record high and low; the sticky and oppressive dew point lines are drawn over the bars
- Water: lake level in feet with the average marked, the high and low named along the top, and each day's lake change beside its rain
- World clocks are as large as the date, and page names no longer shift as pages change
- Fixed: the win probability line could double back and end on the wrong number
- Fixed: live scores for baseball, softball and soccer never appeared when only a football team ID was set

## 0.3.0

- New Water screen (was Lake): a year of lake level with weekly rain at the same inch scale, this week, the 30-day water balance with the lake's own rise beside it, and hardest rain. Lake readings are smoothed over 6 hours to take out wind chop
- New Wind screen (was Water + wind): today hour by hour, the last 30 days, and the wind rose
- Month: a line at the current temperature, and dew point in place of wind
- Today: the difference from this time yesterday, on the line between the two days
- Planes and new-plane alerts show origin and destination for airline flights
- This week's rain beside the lake counts seven days (it was counting up to nine)

## 0.2.6

- METARs: dimmed chart map with airports drawn as small glowing LEDs

## 0.2.5

- Plane alert seconds now shows on the Configuration tab without turning on unused optional settings

## 0.2.4

- New-plane screen stays up 20 seconds by default (was 30)

## 0.2.3

- New setting: Plane alert seconds, how long the new-plane screen stays up (0 turns it off)

## 0.2.2

- METARs: the chart map now lines up with the airport dots

## 0.2.1

- Tides map: drifting water across the whole map shows where the tide is moving water, toward rising coasts and away from falling ones
- Sports screen: larger text, and a whole-game win probability chart (from ESPN's play-by-play) in the box score, live and final

## 0.2.0

- Score ticker along the bottom during live games, and a box score on the sports screen (line score, win probability, leaders, team stats); last result between games
- Tides: rise or fall rate at each station, and animated current arrows at inlets and passes from NOAA current predictions
- Trips from your calendars: Home Assistant calendars or private iCal addresses add the places you're headed, with their forecast, to Elsewhere
- New light chart-style map behind METARs (choose `satellite` for the old one)
- Elsewhere shows up to three places; mountain towns use the forecast for their own elevation, marked ≈
- A place's own nearest weather station is used away from home, with the hourly forecast standing in when its report is blank

## 0.1.1

- Clock shows seconds
- Next-game countdown in hours and minutes, kept current
- Aircraft type after the callsign on plane labels

## 0.1.0

First release as a Home Assistant add-on.

- Home, Planes, METARs, Radar, Tides, Today, Month, Water + wind, Lake and Sports screens
- Settings on the Configuration tab; home location from Home Assistant; nearest airport found automatically
- Screens without their settings are hidden; per-screen display times, and 0 to hide a screen
- Tap or click a screen's name to go to it
- Planes from your own receiver or the adsb.fi and adsb.lol networks, with automatic fallback
- Radar from Iowa State, NOAA nowCOAST or NOAA/NCEP MRMS, with automatic fallback
- Any school athletics calendar feed, with home games worked out from the calendar
