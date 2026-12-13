# 45. Volitelné mapové vrstvy Jízdy

Klient musí jednou získat verzi s podporou všech třinácti vrstev. Další zapnutí známého formátu proběhne přes COP. Starší klient žádnou funkci nezíská pouhým zpřístupněním URL. Všechny volby začínají vypnuté. Načítání, zrušení požadavku ani chyba nesmí změnit vedení po trase, hlasové pokyny, uzavírky ani ETA.

## API

- Přihlášený klient čte `GET /api/v1/map/driver-layers` bez parametrů. Ve verzi `cop-driver-layers-v1` přijímá jen známé, jednoznačné položky s atribucí a `defaultVisible=false`. Výpadek nebo chybějící položka znamená skrýt vrstvu.
- Po výběru jedné položky volá `GET /api/v1/map/driver-features?layerId=public.traffic.flow&bbox=14.405,50.075,14.438,50.09`. Pořadí WGS84 je západ, jih, východ, sever. Obě osy jsou vzestupné s rozpětím nejvýše tři stupně. Mapové okno nesmí obsahovat uživatelské identifikátory. Klient neposílá trasu.
- Výjimkou je [zimní údržba](44_JIZDA_WINTER_ROADS.md). Kromě nabídky pro řidiče musí souhlasit přihlášený katalog mapy. Použije se původní samostatný výřez. Kontext zimní údržby každé varianty trasy zůstává samostatný.
- `cop-driver-features-v1` obsahuje nejvýše 250 prvků a 50 000 pozic dohromady. Bod, linie a polygon včetně děr používají pořadí délka, šířka. Vícedílné geometrie se rozdělují, ID platí pouze uvnitř jedné odpovědi. `FILTERED` značí neúplná data, `TRUNCATED` potřebu přiblížit. Prázdný výřez nepotvrzuje bezpečnost.
- Zobraz zdroj, atribuci a čas v místním pásmu. Platnost končí nejbližším z údajů `validUntil` nabídky, odpovědi a prvku, včetně detailu a offline. Maximální doba do obnovy je 60 sekund. Po změně účtu nebo výřezu zruš načítání i rozpracované snímky. Nepoužívej diskovou cache. Při 400 oprav výřez, při 401 obnov relaci, při 403 znovu ověř nabídku, při 503 skryj nedostupná data.
- [OpenAPI](../../openapi/openapi.json) a [syntetické příklady](../api/examples/driver-layers.synthetic.json) obsahují i budoucí položky. Snímky jsou fiktivní, okamžik testu je 08:15 UTC dne 13. prosince 2026.

## Datové podmínky

| ID | Význam a podmínka zobrazení |
|---|---|
| public.traffic.road_events | Uvedené události s platnými časy. Pro SRTI nejvýše dvě hodiny od pozorování. |
| public.traffic.flow | Průměrná rychlost provozu v km/h včetně nuly. Nepoužívat jako rychlostní limit. |
| public.traffic.winter_maintenance | Plán údržby a případná oblastní hlášení. Bez potvrzení průjezdu pluhu. |
| public.weather.radar_precipitation | Aktuální intenzita, jen čistý rastr EPSG:3857. Polygon je rozsah obrázku. |
| public.weather.radar_nowcast | Pouze čistý snímek s výslovným časem předpovědi. Archiv a samotný horizont nestačí. |
| public.safety.weather_alerts | Platné meteorologické výstrahy. |
| public.weather.webcams | Poloha kamery. Snímek v detailu jen s atribucí a doloženým povolením. |
| public.safety.flood | Vodní stavy nebo průtok. Nelze odvodit zaplavení konkrétní silnice. |
| public.weather.wind_field | Vítr v m/s, případně směr odkud vane ve stupních. |
| public.safety.fire | Hlášení různých zdrojů. Bez automatického závěru o uzavírce. |
| public.mobile.network | Model pokrytí, nikoli příslib spojení. |
| reference.infrastructure.healthcare | Nemocnice, kliniky, lékaři a lékárny bez záruky aktuální dostupnosti. |
| public.outdoor.community_reports | Pouze veřejné moderované stavové hlášení. Bez účtu, příloh a volného textu. |

Obrázek smí přijít jen z příslušné relativní proxy COP s jedinou kontrolovanou relativní cestou v parametru url. Žádné cizí hostitele nebo přesměrování. Uveďte původ i úpravu zobrazení a respektujte podmínky zdroje, včetně omezení dalšího šíření. U TPEG zobrazujte pouze integrovaný výsledek se zdrojem a podmínkami služby. Bez exportu původních dat.
