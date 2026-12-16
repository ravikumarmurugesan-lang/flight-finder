// Static reference data: airports, airlines, booking sites.
// Destination "tags" are editorial descriptions of the kind of trip a place suits
// (b = beach, c = city break, s = sightseeing, n = nature, w = snow / winter, p = theme parks). They are not weather data.
(function (root) {
const CONT = { EU: 'Europe', AS: 'Asia', NA: 'North America', SA: 'South America', AF: 'Africa', OC: 'Oceania' };

// iso, name, continent, airports "IATA|City|lat|lon|tags"
const RAW = [
['DE','Germany','EU',['FRA|Frankfurt|50.04|8.56|cs','HHN|Frankfurt-Hahn|49.95|7.26|','MUC|Munich|48.35|11.79|csw','BER|Berlin|52.37|13.5|cs','DUS|Düsseldorf|51.29|6.77|c','HAM|Hamburg|53.63|9.99|cs','STR|Stuttgart|48.69|9.22|c','CGN|Cologne Bonn|50.87|7.14|cs']],
['US','United States','NA',['JFK|New York|40.64|-73.78|cs','LAX|Los Angeles|33.94|-118.41|bcp','ORD|Chicago|41.98|-87.9|c','SFO|San Francisco|37.62|-122.38|cs','MIA|Miami|25.8|-80.29|bc','ATL|Atlanta|33.64|-84.43|c','SEA|Seattle|47.45|-122.31|cn','DFW|Dallas|32.9|-97.04|c','IAD|Washington|38.95|-77.46|cs','BOS|Boston|42.36|-71.01|cs','MCO|Orlando|28.43|-81.31|cp']],
['CA','Canada','NA',['YYZ|Toronto|43.68|-79.63|c','YVR|Vancouver|49.19|-123.18|cnw','YUL|Montreal|45.47|-73.74|cs','YYC|Calgary|51.13|-114.01|nw']],
['MX','Mexico','NA',['MEX|Mexico City|19.44|-99.07|cs','CUN|Cancún|21.04|-86.87|bsp']],
['BR','Brazil','SA',['GRU|São Paulo|-23.43|-46.47|c','GIG|Rio de Janeiro|-22.81|-43.25|bcs']],
['AR','Argentina','SA',['EZE|Buenos Aires|-34.82|-58.54|cs']],
['CL','Chile','SA',['SCL|Santiago|-33.39|-70.79|cn']],
['CO','Colombia','SA',['BOG|Bogotá|4.7|-74.15|cs']],
['PE','Peru','SA',['LIM|Lima|-12.02|-77.11|cs']],
['GB','United Kingdom','EU',['LHR|London Heathrow|51.47|-0.45|cs','LGW|London Gatwick|51.15|-0.18|cs','MAN|Manchester|53.35|-2.27|c','EDI|Edinburgh|55.95|-3.36|cs']],
['IE','Ireland','EU',['DUB|Dublin|53.42|-6.27|cs']],
['FR','France','EU',['CDG|Paris|49.01|2.55|csp','NCE|Nice|43.66|7.22|bcs','LYS|Lyon|45.73|5.08|c']],
['NL','Netherlands','EU',['AMS|Amsterdam|52.31|4.76|cs']],
['BE','Belgium','EU',['BRU|Brussels|50.9|4.48|cs']],
['ES','Spain','EU',['MAD|Madrid|40.47|-3.56|cs','BCN|Barcelona|41.3|2.08|bcsp','PMI|Palma de Mallorca|39.55|2.74|b','AGP|Málaga|36.67|-4.5|bc','TFS|Tenerife South|28.04|-16.57|bnp','LPA|Gran Canaria|27.93|-15.39|bn','ACE|Lanzarote|28.95|-13.61|bn','FUE|Fuerteventura|28.45|-13.86|b','ALC|Alicante|38.28|-0.56|bc','IBZ|Ibiza|38.87|1.37|b']],
['PT','Portugal','EU',['LIS|Lisbon|38.77|-9.13|cs','OPO|Porto|41.24|-8.68|cs','FAO|Faro|37.01|-7.97|b','FNC|Madeira|32.69|-16.77|bn']],
['IT','Italy','EU',['FCO|Rome|41.8|12.25|cs','MXP|Milan|45.63|8.72|c','VCE|Venice|45.5|12.35|cs','NAP|Naples|40.88|14.29|cs','CTA|Catania (Sicily)|37.47|15.07|bsn','PMO|Palermo (Sicily)|38.18|13.1|bcs','CAG|Cagliari (Sardinia)|39.25|9.06|b','OLB|Olbia (Sardinia)|40.9|9.52|bn']],
['CH','Switzerland','EU',['ZRH|Zurich|47.46|8.55|cnw','GVA|Geneva|46.24|6.11|cnw']],
['AT','Austria','EU',['VIE|Vienna|48.11|16.57|cs','INN|Innsbruck|47.26|11.34|nw','SZG|Salzburg|47.79|13.0|csw']],
['GR','Greece','EU',['ATH|Athens|37.94|23.94|cs','HER|Heraklion (Crete)|35.34|25.18|bsn','RHO|Rhodes|36.41|28.09|bs','CFU|Corfu|39.6|19.91|bs','KGS|Kos|36.79|27.09|b','JTR|Santorini|36.4|25.48|bs']],
['CY','Cyprus','EU',['LCA|Larnaca|34.88|33.62|bs','PFO|Paphos|34.72|32.49|bs']],
['MT','Malta','EU',['MLA|Malta|35.86|14.48|bs']],
['HR','Croatia','EU',['SPU|Split|43.54|16.3|bs','DBV|Dubrovnik|42.56|18.27|bs']],
['TR','Turkey','EU',['IST|Istanbul|41.26|28.74|cs','AYT|Antalya|36.9|30.8|bs','DLM|Dalaman|36.71|28.79|bn','BJV|Bodrum|37.25|27.66|b']],
['SE','Sweden','EU',['ARN|Stockholm|59.65|17.92|cs']],
['NO','Norway','EU',['OSL|Oslo|60.19|11.1|cnw','TOS|Tromsø|69.68|18.92|nw']],
['DK','Denmark','EU',['CPH|Copenhagen|55.62|12.65|csp','BLL|Billund (Legoland)|55.74|9.15|p']],
['FI','Finland','EU',['HEL|Helsinki|60.32|24.96|cnw','RVN|Rovaniemi (Lapland)|66.56|25.83|nw']],
['PL','Poland','EU',['WAW|Warsaw|52.17|20.97|c','KRK|Kraków|50.08|19.78|cs']],
['CZ','Czechia','EU',['PRG|Prague|50.1|14.26|cs']],
['HU','Hungary','EU',['BUD|Budapest|47.44|19.26|cs']],
['IN','India','AS',['DEL|Delhi|28.56|77.1|cs','BOM|Mumbai|19.09|72.87|c','BLR|Bengaluru|13.2|77.71|c','MAA|Chennai|12.99|80.17|cs','HYD|Hyderabad|17.24|78.43|cs','COK|Kochi|10.15|76.4|bn','CCU|Kolkata|22.65|88.45|cs','GOI|Goa|15.38|73.83|b']],
['LK','Sri Lanka','AS',['CMB|Colombo|7.18|79.88|bns']],
['NP','Nepal','AS',['KTM|Kathmandu|27.7|85.36|ns']],
['BD','Bangladesh','AS',['DAC|Dhaka|23.84|90.4|c']],
['PK','Pakistan','AS',['KHI|Karachi|24.91|67.16|c','LHE|Lahore|31.52|74.4|cs']],
['MV','Maldives','AS',['MLE|Malé|4.19|73.53|bn']],
['AE','United Arab Emirates','AS',['DXB|Dubai|25.25|55.36|bcp','AUH|Abu Dhabi|24.43|54.65|bcp']],
['QA','Qatar','AS',['DOH|Doha|25.27|51.61|c']],
['SA','Saudi Arabia','AS',['RUH|Riyadh|24.96|46.7|c','JED|Jeddah|21.68|39.16|c']],
['CN','China','AS',['PEK|Beijing|40.08|116.58|cs','PVG|Shanghai|31.14|121.81|cs','CAN|Guangzhou|23.39|113.3|c']],
['HK','Hong Kong','AS',['HKG|Hong Kong|22.31|113.91|csp']],
['JP','Japan','AS',['HND|Tokyo|35.55|139.78|csp','KIX|Osaka|34.43|135.24|cs']],
['KR','South Korea','AS',['ICN|Seoul|37.46|126.44|cs']],
['TW','Taiwan','AS',['TPE|Taipei|25.08|121.23|cs']],
['SG','Singapore','AS',['SIN|Singapore|1.36|103.99|csp']],
['MY','Malaysia','AS',['KUL|Kuala Lumpur|2.75|101.71|c']],
['TH','Thailand','AS',['BKK|Bangkok|13.69|100.75|cs','HKT|Phuket|8.11|98.32|bn']],
['VN','Vietnam','AS',['SGN|Ho Chi Minh City|10.82|106.66|cs','HAN|Hanoi|21.22|105.81|cs']],
['ID','Indonesia','AS',['CGK|Jakarta|-6.13|106.66|c','DPS|Bali|-8.75|115.17|bns']],
['PH','Philippines','AS',['MNL|Manila|14.51|121.02|c']],
['AU','Australia','OC',['SYD|Sydney|-33.95|151.18|bcs','MEL|Melbourne|-37.67|144.84|c','BNE|Brisbane|-27.38|153.12|b','PER|Perth|-31.94|115.97|b']],
['NZ','New Zealand','OC',['AKL|Auckland|-37.01|174.79|cn','CHC|Christchurch|-43.49|172.53|n']],
['FJ','Fiji','OC',['NAN|Nadi|-17.76|177.44|b']],
['ZA','South Africa','AF',['JNB|Johannesburg|-26.14|28.25|cn','CPT|Cape Town|-33.97|18.6|bcn']],
['EG','Egypt','AF',['CAI|Cairo|30.12|31.41|cs','HRG|Hurghada|27.18|33.8|bn','SSH|Sharm el-Sheikh|27.98|34.39|bn']],
['MA','Morocco','AF',['CMN|Casablanca|33.37|-7.59|c','RAK|Marrakesh|31.61|-8.04|cs','AGA|Agadir|30.33|-9.41|b']],
['KE','Kenya','AF',['NBO|Nairobi|-1.32|36.93|n']],
['NG','Nigeria','AF',['LOS|Lagos|6.58|3.32|c']],
['ET','Ethiopia','AF',['ADD|Addis Ababa|8.98|38.8|s']],
['GH','Ghana','AF',['ACC|Accra|5.61|-0.17|c']],
['TZ','Tanzania','AF',['ZNZ|Zanzibar|-6.22|39.22|bs']],
['IS','Iceland','EU',['KEF|Reykjavík|63.99|-22.62|nw']],
['CV','Cape Verde','AF',['SID|Sal|16.74|-22.95|b']],
['TN','Tunisia','AF',['DJE|Djerba|33.88|10.78|b']],
['OM','Oman','AS',['MCT|Muscat|23.59|58.28|bsn']],
['DO','Dominican Republic','NA',['PUJ|Punta Cana|18.57|-68.36|b']],
['CU','Cuba','NA',['VRA|Varadero|23.03|-81.44|b']],
['JM','Jamaica','NA',['MBJ|Montego Bay|18.5|-77.91|bn']],
['BB','Barbados','NA',['BGI|Barbados|13.07|-59.49|b']],
['MU','Mauritius','AF',['MRU|Mauritius|-20.43|57.68|bn']]
];

const C = RAW.map(([iso, name, cont, ap]) => ({
  iso, name, cont,
  ap: ap.map(s => { const [c, city, la, lo, tags] = s.split('|'); return { c, city, la: +la, lo: +lo, tags: tags || '', iso, country: name, cont }; })
})).sort((a, b) => a.name.localeCompare(b.name));
const byIso = Object.fromEntries(C.map(c => [c.iso, c]));
const ALL = C.flatMap(c => c.ap);
const byCode = Object.fromEntries(ALL.map(a => [a.c, a]));

// Airport -> city code used by fare feeds (an origin city code can include several airports,
// so the price helper filters results back to the airports the user chose).
const CITY = { JFK:'NYC',LHR:'LON',LGW:'LON',CDG:'PAR',FCO:'ROM',MXP:'MIL',IAD:'WAS',ORD:'CHI',ARN:'STO',HND:'TYO',KIX:'OSA',ICN:'SEL',PEK:'BJS',PVG:'SHA',CGK:'JKT',GRU:'SAO',GIG:'RIO',EZE:'BUE',YYZ:'YTO',YUL:'YMQ',CMN:'CAS',DUS:'DUS',CGN:'CGN',BER:'BER',TFS:'TCI' };

const CURS = ['EUR','USD','GBP','INR','AED','AUD','CAD','SGD','JPY','CNY','CHF','ZAR','BRL','MXN','SAR','THB','MYR','NZD','SEK','NOK','DKK','PLN','CZK','HUF','TRY'];
const CURBY = { DE:'EUR',FR:'EUR',ES:'EUR',IT:'EUR',NL:'EUR',BE:'EUR',PT:'EUR',IE:'EUR',AT:'EUR',GR:'EUR',FI:'EUR',CY:'EUR',MT:'EUR',HR:'EUR',US:'USD',GB:'GBP',IN:'INR',AE:'AED',AU:'AUD',CA:'CAD',SG:'SGD',JP:'JPY',CN:'CNY',CH:'CHF',ZA:'ZAR',BR:'BRL',MX:'MXN',SA:'SAR',TH:'THB',MY:'MYR',NZ:'NZD',SE:'SEK',NO:'NOK',DK:'DKK',PL:'PLN',CZ:'CZK',HU:'HUF',TR:'TRY' };

const XC = {PA:['Panama','NA'],TT:['Trinidad & Tobago','NA'],IS:['Iceland','EU'],LV:['Latvia','EU'],RS:['Serbia','EU'],RO:['Romania','EU'],LU:['Luxembourg','EU'],BH:['Bahrain','AS'],OM:['Oman','AS'],KW:['Kuwait','AS'],JO:['Jordan','AS'],IL:['Israel','AS'],LB:['Lebanon','AS'],BN:['Brunei','AS'],UZ:['Uzbekistan','AS'],KZ:['Kazakhstan','AS'],MN:['Mongolia','AS'],PF:['French Polynesia','OC'],PG:['Papua New Guinea','OC'],RW:['Rwanda','AF'],DZ:['Algeria','AF'],TN:['Tunisia','AF'],SC:['Seychelles','AF'],CI:["Côte d'Ivoire",'AF'],TG:['Togo','AF'],UG:['Uganda','AF']};
const cInfo = iso => byIso[iso] ? [byIso[iso].name, byIso[iso].cont] : XC[iso] || [iso, ''];
const ALN = { S: 'Star Alliance', O: 'oneworld', T: 'SkyTeam', L: 'Low-cost' };
// name|country|alliance|website  (general directory: headquarters, not proof an airline flies a route)
const AIR = `American Airlines|US|O|aa.com;Delta Air Lines|US|T|delta.com;United Airlines|US|S|united.com;Alaska Airlines|US|O|alaskaair.com;JetBlue|US||jetblue.com;Southwest|US|L|southwest.com;Spirit|US|L|spirit.com;Frontier|US|L|flyfrontier.com;Hawaiian Airlines|US||hawaiianairlines.com;Allegiant|US|L|allegiantair.com;Sun Country|US|L|suncountry.com;Breeze Airways|US|L|flybreeze.com;Air Canada|CA|S|aircanada.com;WestJet|CA||westjet.com;Porter Airlines|CA||flyporter.com;Flair Airlines|CA|L|flyflair.com;Air Transat|CA||airtransat.com;Aeroméxico|MX|T|aeromexico.com;Volaris|MX|L|volaris.com;Viva Aerobus|MX|L|vivaaerobus.com;Copa Airlines|PA|S|copaair.com;Caribbean Airlines|TT||caribbean-airlines.com;Avianca|CO|S|avianca.com;LATAM|CL||latamairlines.com;JetSMART|CL|L|jetsmart.com;Sky Airline|CL|L|skyairline.com;GOL|BR|L|voegol.com.br;Azul|BR||voeazul.com.br;Aerolíneas Argentinas|AR|T|aerolineas.com.ar;British Airways|GB|O|britishairways.com;Virgin Atlantic|GB|T|virginatlantic.com;easyJet|GB|L|easyjet.com;Jet2|GB|L|jet2.com;TUI Airways|GB||tui.co.uk;Aer Lingus|IE||aerlingus.com;Ryanair|IE|L|ryanair.com;Air France|FR|T|airfrance.com;Corsair|FR||flycorsair.com;French bee|FR|L|frenchbee.com;KLM|NL|T|klm.com;Transavia|NL|L|transavia.com;Lufthansa|DE|S|lufthansa.com;Eurowings|DE|L|eurowings.com;Condor|DE||condor.com;Discover Airlines|DE||discover-airlines.com;TUIfly|DE||tuifly.com;SWISS|CH|S|swiss.com;Edelweiss|CH||flyedelweiss.com;Austrian Airlines|AT|S|austrian.com;Brussels Airlines|BE|S|brusselsairlines.com;Luxair|LU||luxair.lu;Iberia|ES|O|iberia.com;Vueling|ES|L|vueling.com;Air Europa|ES|T|aireuropa.com;Volotea|ES|L|volotea.com;Iberia Express|ES|L|iberiaexpress.com;Binter|ES||bintercanarias.com;TAP Air Portugal|PT|S|flytap.com;ITA Airways|IT|T|ita-airways.com;Neos|IT||neosair.it;Aegean Airlines|GR|S|aegeanair.com;Sky Express|GR||skyexpress.gr;Cyprus Airways|CY||cyprusairways.com;KM Malta Airlines|MT||kmmaltairlines.com;Turkish Airlines|TR|S|turkishairlines.com;Pegasus|TR|L|flypgs.com;SunExpress|TR||sunexpress.com;AJet|TR|L|ajet.com;SAS|SE|T|flysas.com;Norwegian|NO|L|norwegian.com;Widerøe|NO||wideroe.no;Finnair|FI|O|finnair.com;Icelandair|IS||icelandair.com;PLAY|IS|L|flyplay.com;LOT Polish Airlines|PL|S|lot.com;Smartwings|CZ||smartwings.com;Wizz Air|HU|L|wizzair.com;airBaltic|LV||airbaltic.com;Croatia Airlines|HR|S|croatiaairlines.com;Air Serbia|RS||airserbia.com;TAROM|RO|T|tarom.ro;Emirates|AE||emirates.com;Etihad Airways|AE||etihad.com;flydubai|AE|L|flydubai.com;Air Arabia|AE|L|airarabia.com;Qatar Airways|QA|O|qatarairways.com;Saudia|SA|T|saudia.com;flynas|SA|L|flynas.com;flyadeal|SA|L|flyadeal.com;Riyadh Air|SA||riyadhair.com;Gulf Air|BH||gulfair.com;Oman Air|OM|O|omanair.com;SalamAir|OM|L|salamair.com;Kuwait Airways|KW||kuwaitairways.com;Jazeera Airways|KW|L|jazeeraairways.com;Royal Jordanian|JO|O|rj.com;El Al|IL||elal.com;Middle East Airlines|LB|T|mea.com.lb;Air India|IN|S|airindia.com;IndiGo|IN|L|goindigo.in;Air India Express|IN|L|airindiaexpress.com;SpiceJet|IN|L|spicejet.com;Akasa Air|IN|L|akasaair.com;SriLankan Airlines|LK|O|srilankan.com;Biman Bangladesh|BD||biman-airlines.com;US-Bangla Airlines|BD||usbair.com;PIA|PK||piac.com.pk;Airblue|PK||airblue.com;Nepal Airlines|NP||nepalairlines.com.np;Buddha Air|NP||buddhaair.com;Maldivian|MV||maldivian.aero;Singapore Airlines|SG|S|singaporeair.com;Scoot|SG|L|flyscoot.com;Cathay Pacific|HK|O|cathaypacific.com;HK Express|HK|L|hkexpress.com;Japan Airlines|JP|O|jal.co.jp;ANA|JP|S|ana.co.jp;Peach|JP|L|flypeach.com;ZIPAIR|JP|L|zipair.net;Korean Air|KR|T|koreanair.com;Asiana Airlines|KR|S|flyasiana.com;Jeju Air|KR|L|jejuair.net;T'way Air|KR|L|twayair.com;Air China|CN|S|airchina.com;China Eastern|CN|T|ceair.com;China Southern|CN||csair.com;Hainan Airlines|CN||hainanairlines.com;Xiamen Airlines|CN|T|xiamenair.com;Sichuan Airlines|CN||sichuanair.com;Spring Airlines|CN|L|ch.com;EVA Air|TW|S|evaair.com;China Airlines|TW|T|china-airlines.com;STARLUX|TW||starlux-airlines.com;Thai Airways|TH|S|thaiairways.com;Bangkok Airways|TH||bangkokair.com;Thai AirAsia|TH|L|airasia.com;Thai Lion Air|TH|L|lionairthai.com;Malaysia Airlines|MY|O|malaysiaairlines.com;AirAsia|MY|L|airasia.com;AirAsia X|MY|L|airasia.com;Batik Air|MY||batikair.com;Garuda Indonesia|ID|T|garuda-indonesia.com;Lion Air|ID|L|lionair.co.id;Citilink|ID|L|citilink.co.id;Philippine Airlines|PH||philippineairlines.com;Cebu Pacific|PH|L|cebupacificair.com;Vietnam Airlines|VN|T|vietnamairlines.com;VietJet Air|VN|L|vietjetair.com;Bamboo Airways|VN||bambooairways.com;Royal Brunei|BN||flyroyalbrunei.com;Uzbekistan Airways|UZ||uzairways.com;Air Astana|KZ||airastana.com;MIAT Mongolian|MN||miat.com;Qantas|AU|O|qantas.com;Jetstar|AU|L|jetstar.com;Virgin Australia|AU||virginaustralia.com;Rex Airlines|AU||rex.com.au;Air New Zealand|NZ|S|airnewzealand.com;Fiji Airways|FJ|O|fijiairways.com;Air Tahiti Nui|PF||airtahitinui.com;Air Niugini|PG||airniugini.com.pg;Ethiopian Airlines|ET|S|ethiopianairlines.com;EgyptAir|EG|S|egyptair.com;Kenya Airways|KE|T|kenya-airways.com;Royal Air Maroc|MA|O|royalairmaroc.com;Air Arabia Maroc|MA|L|airarabia.com;South African Airways|ZA||flysaa.com;FlySafair|ZA|L|flysafair.co.za;Airlink|ZA||flyairlink.com;RwandAir|RW||rwandair.com;Air Mauritius|MU||airmauritius.com;Air Peace|NG||flyairpeace.com;Air Tanzania|TZ||airtanzania.co.tz;Air Algérie|DZ||airalgerie.dz;Tunisair|TN||tunisair.com;Air Seychelles|SC||airseychelles.com;Air Côte d'Ivoire|CI||aircotedivoire.com;ASKY Airlines|TG||flyasky.com;Uganda Airlines|UG||ugandairlines.com;Africa World Airlines|GH||flyaw.com`
  .split(';').map(s => { const [n, iso, al, w] = s.split('|'); const [cn, ct] = cInfo(iso); return { n, iso, al, w, cn, ct }; });

const EXPERIENCES = [
  ['beach', 'Beach', 'b'], ['sights', 'Sightseeing', 's'], ['city', 'City break', 'c'], ['nature', 'Nature', 'n'],
  ['warm', 'Warm weather', null], ['pool', 'Pool', null], ['parks', 'Theme parks', 'p'], ['snow', 'Snow & winter', 'w'], ['mixed', 'Mixed / no preference', '']
];

// Typical (long-term average) daily high in °C for each month, then the months with the most rain.
// Climate averages, not forecasts: they say what a month is usually like.
const CLIM_RAW = {FRA:'4,6,11,15,20,23,25,25,20,14,8,5',HHN:'3,5,9,13,18,21,23,23,19,13,7,4',MUC:'3,5,10,14,19,22,24,24,19,14,8,4',BER:'3,5,9,14,19,22,24,24,19,13,7,4',DUS:'6,7,11,15,19,22,24,24,20,15,10,6',HAM:'3,5,8,13,18,21,23,23,18,13,8,4',STR:'4,6,11,15,19,23,25,25,20,14,8,5',CGN:'5,7,11,15,19,22,24,24,20,15,9,6',JFK:'4,6,10,17,22,27,29,29,25,19,13,7',LAX:'20,20,20,21,22,23,25,26,26,24,22,20',ORD:'0,2,8,15,21,27,29,28,24,17,9,2',SFO:'14,16,17,18,19,21,22,22,23,21,17,14',MIA:'24,25,26,28,30,31,32,32,31,29,27,25|6,7,8,9,10',ATL:'11,14,18,23,27,31,32,32,29,23,18,12',SEA:'8,9,12,15,18,21,24,24,21,15,10,7|11,12,1',DFW:'14,17,21,25,29,34,36,36,32,26,19,14',IAD:'6,8,13,20,25,29,31,30,26,20,14,8',BOS:'2,4,8,14,19,25,28,27,23,17,11,5',MCO:'22,24,26,28,31,33,33,33,32,29,26,23|6,7,8,9',YYZ:'-2,-1,4,11,18,24,27,26,21,14,7,1',YVR:'7,8,10,13,17,19,22,22,19,14,9,6|11,12,1',YUL:'-5,-3,3,12,19,24,26,25,20,13,5,-2',YYC:'-1,1,4,11,16,20,23,23,18,12,4,0',MEX:'22,24,26,27,27,25,24,24,23,23,23,22|6,7,8,9',CUN:'28,28,30,31,32,33,33,33,32,31,29,28|9,10',GRU:'28,28,27,25,23,22,22,23,24,25,26,27|12,1,2',GIG:'30,31,30,28,26,25,25,26,25,26,28,29|12,1,2,3',EZE:'30,29,26,23,19,16,15,17,19,22,26,29',SCL:'30,29,27,23,18,15,15,17,19,23,26,29',BOG:'19,20,19,19,19,18,18,19,19,19,19,19|4,5,10,11',LIM:'26,27,26,25,22,20,19,19,20,21,23,25',LHR:'8,9,12,15,18,22,24,23,20,16,11,9',LGW:'8,9,11,14,18,21,23,23,20,16,11,8',MAN:'7,8,10,13,16,19,21,20,18,14,10,7',EDI:'7,7,9,12,15,17,19,19,16,13,9,7',DUB:'8,9,10,13,15,18,20,19,17,14,10,8',CDG:'7,8,12,16,20,23,25,25,21,16,11,8',NCE:'13,13,15,17,21,25,27,28,25,21,17,14',LYS:'6,8,13,16,21,25,28,27,23,17,10,7',AMS:'6,7,10,14,18,20,22,22,19,15,10,7',BRU:'6,7,11,15,19,21,23,23,20,15,10,6',MAD:'10,12,16,18,22,28,32,31,26,19,13,10',BCN:'14,15,17,19,22,26,28,29,26,22,17,14',PMI:'15,15,17,20,23,28,31,31,28,24,19,16',AGP:'17,18,20,21,24,28,30,31,28,24,20,18',TFS:'22,22,23,23,24,26,28,29,28,27,25,23',LPA:'21,21,22,22,23,24,25,26,26,26,24,22',ACE:'21,22,23,24,25,27,28,29,28,27,24,22',FUE:'21,21,22,23,24,25,27,28,27,26,24,22',ALC:'17,18,20,22,25,29,31,32,29,25,21,18',IBZ:'15,16,18,20,23,27,30,30,28,24,19,16',LIS:'15,16,19,20,23,26,28,29,27,23,18,15',OPO:'14,15,17,18,20,23,25,26,24,21,17,14',FAO:'16,17,19,21,23,27,29,29,27,23,19,17',FNC:'19,19,20,20,21,23,25,26,26,25,22,20',FCO:'12,13,15,18,23,27,30,31,27,22,17,13',MXP:'6,9,14,17,22,26,29,28,24,18,11,7',VCE:'7,9,13,17,22,26,28,28,24,18,12,8',NAP:'12,13,16,19,23,28,30,31,27,22,17,13',CTA:'15,16,18,21,25,29,32,33,29,25,20,17',PMO:'15,15,17,19,23,27,29,30,28,24,20,16',CAG:'14,15,17,19,23,28,31,31,28,24,19,16',OLB:'14,14,16,19,23,27,30,30,27,23,18,15',ZRH:'3,5,10,14,18,22,24,24,19,14,8,4',GVA:'5,6,11,15,19,23,26,25,21,15,9,5',VIE:'3,5,10,16,21,24,26,26,21,15,8,4',INN:'2,5,10,15,20,23,25,24,20,15,8,3',SZG:'3,5,10,15,19,22,24,24,20,15,8,4',ATH:'13,14,16,20,25,30,33,33,29,24,19,15',HER:'15,16,17,20,24,28,29,29,27,24,20,17',RHO:'15,16,17,20,24,28,31,31,28,24,20,17',CFU:'14,15,17,20,25,29,32,32,28,23,19,15',KGS:'15,16,18,21,25,29,31,31,28,25,21,17',JTR:'14,15,16,19,23,27,29,29,27,23,19,16',LCA:'17,17,19,23,26,30,33,33,31,28,23,19',PFO:'17,17,19,21,24,27,30,30,29,26,22,19',MLA:'16,16,17,20,24,28,31,31,28,25,21,17',SPU:'11,12,14,18,23,27,30,30,26,21,16,12',DBV:'12,13,15,18,22,26,29,29,26,22,17,14',IST:'9,9,11,16,21,26,28,29,25,20,15,11',AYT:'15,16,18,22,26,31,34,34,31,27,21,17',DLM:'15,16,19,23,28,33,36,36,32,27,21,16',BJV:'15,16,18,22,26,31,34,34,30,26,21,17',ARN:'-1,-1,3,9,16,20,23,21,16,10,4,1',OSL:'-2,-1,4,10,16,20,22,21,16,9,3,-1',TOS:'-2,-2,0,3,8,13,16,15,10,5,1,-1',CPH:'3,3,6,11,16,19,22,21,18,13,8,5',BLL:'3,3,6,11,16,19,21,21,17,12,7,4',HEL:'-3,-3,1,8,15,19,22,20,15,8,3,-1',RVN:'-9,-8,-3,3,10,17,20,17,11,3,-3,-7',KEF:'3,3,4,6,10,12,14,14,11,7,4,3',WAW:'1,2,7,14,20,22,24,24,18,12,6,2',KRK:'2,3,8,15,20,23,25,25,19,14,7,2',PRG:'2,4,9,14,19,22,25,25,19,13,7,3',BUD:'3,6,11,17,22,25,28,28,22,16,8,4',DEL:'21,24,30,36,40,39,35,34,34,33,28,23|7,8',BOM:'31,31,33,33,34,32,30,30,31,33,34,32|6,7,8,9',BLR:'28,31,33,34,33,29,28,28,28,28,27,27|8,9,10',MAA:'29,31,33,35,38,37,35,35,34,32,29,29|10,11,12',HYD:'29,32,35,38,39,34,31,30,31,30,29,28|7,8,9',COK:'31,31,32,32,31,29,28,29,29,30,30,31|6,7,8',CCU:'26,29,34,36,36,34,32,32,32,32,29,26|6,7,8,9',GOI:'32,32,32,33,33,31,29,29,30,32,33,33|6,7,8,9',CMB:'30,31,31,31,31,30,29,29,29,29,29,29|5,6,10,11',KTM:'19,21,25,28,29,29,28,28,28,27,23,20|6,7,8,9',DAC:'25,28,32,33,33,32,31,31,32,31,29,26|6,7,8,9',KHI:'26,27,31,34,35,35,33,32,32,34,31,27',LHE:'19,22,27,33,38,39,36,35,34,32,26,21|7,8',MLE:'30,31,31,32,31,31,30,30,30,30,30,30|5,6,7,8,9,10',DXB:'24,25,28,33,38,40,41,41,39,35,30,26',AUH:'24,26,29,34,39,41,42,42,40,36,30,26',DOH:'22,24,27,33,38,41,41,41,39,35,29,24',MCT:'25,26,29,34,39,40,38,35,35,34,30,27',RUH:'20,23,27,33,39,42,43,43,40,34,27,22',JED:'29,29,31,33,36,37,38,38,36,35,32,30',PEK:'2,5,12,20,27,31,31,30,26,19,10,3',PVG:'8,10,14,20,25,28,32,32,28,23,17,11|6',CAN:'18,19,22,26,30,32,33,33,32,29,25,20|5,6,7,8',HKG:'19,19,22,25,29,31,32,32,31,28,24,20|6,7,8',HND:'10,10,13,19,23,26,30,31,27,21,17,12|6',KIX:'9,10,14,20,24,28,32,33,29,23,17,12|6',ICN:'1,4,10,17,22,26,28,30,26,19,11,4|7',TPE:'19,20,22,26,29,32,34,34,31,27,24,20|6,8',SIN:'30,31,32,32,32,31,31,31,31,31,31,30|11,12',KUL:'32,33,33,33,33,33,32,32,32,32,32,32|10,11',BKK:'32,33,34,35,34,33,33,33,32,32,32,31|6,7,8,9,10',HKT:'32,33,33,33,32,31,31,31,30,30,31,31|5,6,7,8,9,10',SGN:'32,33,34,35,34,33,32,32,32,31,31,31|6,7,8,9,10',HAN:'19,20,23,28,32,33,33,32,31,29,25,22|6,7,8,9',CGK:'30,30,31,32,32,32,32,32,33,33,32,31|12,1,2',DPS:'31,31,31,31,31,30,29,30,31,32,32,31|12,1,2,3',MNL:'30,31,33,34,34,33,31,31,31,31,31,30|6,7,8,9,10',SYD:'26,26,25,23,20,17,17,18,20,22,24,25',MEL:'26,26,24,20,17,14,14,15,17,20,22,24',BNE:'30,29,28,26,24,21,21,22,25,27,28,29|1,2',PER:'31,32,30,26,22,19,18,19,20,23,27,29',AKL:'24,25,23,21,18,16,15,16,17,19,21,23',CHC:'22,22,20,17,14,11,11,12,15,17,19,21',NAN:'31,31,31,30,29,28,28,28,29,30,30,31|1,2,3',JNB:'26,26,25,22,19,17,17,20,23,25,25,26|12,1,2',CPT:'26,27,25,23,20,18,18,18,19,21,24,25|6,7,8',CAI:'19,21,24,28,33,35,35,35,33,30,25,21',HRG:'22,23,25,29,32,34,35,35,33,31,27,23',SSH:'22,23,25,29,33,36,37,37,34,31,27,23',CMN:'18,18,20,21,23,24,26,27,26,25,21,19',RAK:'18,20,23,25,29,33,37,37,32,28,22,19',AGA:'21,22,23,23,24,25,27,28,27,26,24,22',DJE:'17,18,20,23,26,30,33,33,30,27,22,18',SID:'25,25,26,26,27,27,28,29,30,29,28,26|9',NBO:'25,27,26,24,23,22,21,22,24,25,23,24|4,5,11',LOS:'32,33,33,32,31,29,28,28,29,30,31,32|5,6,7',ADD:'23,24,25,25,25,23,20,20,21,22,22,22|7,8',ACC:'31,32,32,32,31,29,28,27,28,30,31,31|5,6',ZNZ:'32,32,32,30,29,29,28,28,29,30,31,32|4,5',MRU:'30,30,30,29,27,26,25,25,26,27,28,30|1,2,3',PUJ:'29,29,29,30,30,31,31,31,31,31,30,29|5,9,10',VRA:'26,27,28,29,30,31,32,32,31,30,28,27|6,9,10',MBJ:'30,30,30,31,31,32,32,32,32,31,31,30|5,9,10',BGI:'29,29,30,30,31,31,31,31,31,31,30,29|8,9,10,11'};
const CLIM = Object.fromEntries(Object.entries(CLIM_RAW).map(([k, v]) => { const [h, w] = v.split('|'); return [k, { hi: h.split(',').map(Number), wet: w ? w.split(',').map(Number) : [] }]; }));

const data = { CLIM, CONT, C, byIso, ALL, byCode, CITY, CURS, CURBY, AIR, ALN, EXPERIENCES };
if (typeof module === 'object' && module.exports) module.exports = data; else root.FFDATA = data;
})(typeof window !== 'undefined' ? window : globalThis);
