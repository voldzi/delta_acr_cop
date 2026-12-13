# 44. Zimní údržba pro mapu COP a Jízdy

Kandidát pro společnou přejímku. Produkční stav ověřujte přes přihlášený katalog i samostatný výřez. Samotné objevení vrstvy SIM ve starším obecném katalogu COP nestačí. Klient při neúplném kontraktu funkci skryje. Zdroj pravdy je [OpenAPI COP](../../openapi/openapi.json), zejména `CopWinterRoads`, `CopWinterFeature` a `SituationDataWinterRoute`.

## Čtení

1. Přihlášený klient načte `GET /api/v1/map/catalog` (`map-catalog-v1`). Vyžaduje `layerId=public.traffic.winter_maintenance`, `audience=authenticated`, `styleProfile=winter-roads-v1`, `enabled=true`, `selectable=true`, `defaultVisible=false`, `query.providerId=sim.situation-data` a přesně `query.providerLayerIds=["traffic.winter_maintenance"]`. Skupina Doprava. Název začínající public neuděluje oprávnění.
2. Teprve po výběru vrstvy a zastavení posunu volejte přes COP `GET /api/v1/traffic/winter-maintenance?bbox=14.405,50.075,14.438,50.09`. Jediný parametr je WGS84 v desetinných stupních západ,jih,východ,sever, obě osy vzestupně. Nepřipojujte limit, zdroj, souřadnice z GPS ani klíč SIM. Obvyklá relace COP nebo bearer uživatele. Mimo veřejné mapové dotazy, diskovou cache, analytiku a sdílení.
3. HTTP 200 nese `contractVersion=cop-winter-roads-v1`, `type=FeatureCollection`, `generatedAt`, `features` a `warnings`. Nejvýše 1 500 prvků a 50 000 pozic včetně bodů. `WINTER_VIEW_TRUNCATED` vyžaduje přiblížení. `NDIC_WINTER_NOT_CONFIGURED` znamená, že oblastní hlášení ŘSD nejsou dostupná. `WINTER_DATA_FILTERED` znamená neúplné informace. HTTP 400 pro chybný výřez, 401 bez platné relace a 503 při vypnutí nebo nedostupnosti zdroje, vždy v obvyklé chybové obálce COP s correlationId. Výpadek této vrstvy nemá zastavit mapu.
4. V každém prvku je `properties.providerProperties.winterRoads` s verzí `sim-winter-roads-v1` a `advisoryOnly=true`. Platí od `validFrom` včetně, do `validUntil` bez koncového okamžiku. Časy jsou ISO 8601, zobrazit v Europe/Prague. Odstraňte propadlé položky i offline, v otevřeném detailu a po návratu z pozadí. Při změně účtu, skrytí vrstvy nebo jiném výřezu zrušte starý požadavek a nepoužívejte jeho výsledek.
5. Obě běžné operace POST `/api/v1/routing/route` a `/api/v1/routing/alternatives` zachovávají zvlášť pro každou variantu platné `routes[i].winterRoads`. Obsah je volitelný. Při neplatnosti nebo expiraci vynechte příslušnou sekci, nikdy ji nekopírujte mezi variantami. Stav `nearby_reports` má nejvýše 12 hlášení. `distanceFromRouteM` je přibližná vzdálenost trasy od referenčního bodu oblasti v metrech (0 až 5 000). `unavailable`, `not_evaluated`, `no_nearby_reports` ani chybějící údaje nepotvrzují sjízdnost. Žádné automatické zásahy do uzavírek, ETA, výběru trasy, rychlosti nebo hlasových pokynů.

## Význam a původ

- TSK poskytuje liniový plán od přiblížení 13 pod aktivní trasou. Pořadí 1A, 1B, 2, 3, externí, bez údržby a neuvedeno rozlišujte i textem. `publishedAt` je čas úpravy plánu, o průjezdu pluhu nic nevypovídá. Uvádějte IPR Praha / TSK hl. m. Prahy, zpracování SIM, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- ŘSD ČR / NDIC poskytuje hlášení za oblast od přiblížení 6. Na společném bodu seskupte třídy silnic. `observedAt` je čas vydání. Bod neoznačuje konkrétní překážku. Ani `caution=false` nepotvrzuje bezpečný průjezd. K živým hlášením je nutný samostatný odběr ŘSD. SSOK bez geometrie se nekreslí.
- [Syntetický výřez SIM](../api/examples/winter-map.synthetic.json) obsahuje dva prvky bez transportní obálky. Testovací čas je 13. 12. 2026 08:15 UTC. V 09:00 UTC musejí oba zmizet. Ukázku nikdy nepoužívejte jako náhradní data.

## Přejímka 13. prosince 2026

V izolovaném COP prošel výřez se dvěma syntetickými prvky a jejich vyřazení přesně na hranici platnosti. Bez přihlášení vrací výřez 401. Po vypnutí vrací přihlášenému 503 bez požadavku na SIM. Test obecného dotazu na dopravu v obou režimech vložil do odpovědi poskytovatele chráněná data a ověřil jejich odfiltrování pro anonymní i přihlášenou mapu.

V 00:59 UTC validátor z tohoto sestavení přijal přes interní službu COP všech 954 linií TSK v uvedeném pražském výřezu. SIM vrátil `NDIC_WINTER_NOT_CONFIGURED` a jednu platnou variantu s `winterRoads.status=unavailable`. Ověření nasazeného přihlášeného výřezu COP a fyzického telefonu při tomto čtení neproběhlo.

## Zapnutí a návrat

Výchozí `COP_WINTER_ROADS_ENABLED=false`. Povolení vyžaduje současně ověřený produkční zdroj SIM, pevný interní základ definovaný v adaptéru SIM a stávající identitu COP pro geografické služby v `COP_ROUTING_PLANNING_SERVICE_TOKEN`. Server používá bearer jen na vyhrazeném GET `features` s pevnými `layers=traffic`, `source=winter_maintenance`, `limit=1500` a na interním výpočtu variant. Obě rozhraní COP pro výpočet trasy už v předchozí verzi používala jednu interní operaci pro varianty. Přesměrování je zakázané. Při chybě autentizace se nepokoušejte požadavek opakovat s jinou identitou.

Po společné kontrole schématu, izolovaných testech a schválení aktivace použijte stávající řízený postup COP pro API včetně ověření původního obrazu, aktivního profilu a návratu. Následuje web a až po přihlášeném ověření katalogu, výřezu a variant připojení mobilní aplikace. Při chybě vypněte pouze příznak v původním profilu a ověřte nezměněné běžné trasy včetně uzavírek. Neměňte token používaný pro plánování. Živý odběr ŘSD schvaluje a ověřuje SIM odděleně.
