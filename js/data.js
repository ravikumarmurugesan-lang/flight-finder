// Static reference data: airports, airlines, booking sites.
// Destination "tags" are editorial descriptions of the kind of trip a place suits
// (b = beach, c = city break, s = sightseeing, n = nature). They are not weather data.
(function (root) {
const CONT = { EU: 'Europe', AS: 'Asia', NA: 'North America', SA: 'South America', AF: 'Africa', OC: 'Oceania' };

// iso, name, continent, airports "IATA|City|lat|lon|tags"
const RAW = [
['DE','Germany','EU',['FRA|Frankfurt|50.04|8.56|cs','HHN|Frankfurt-Hahn|49.95|7.26|','MUC|Munich|48.35|11.79|cs','BER|Berlin|52.37|13.5|cs','DUS|Düsseldorf|51.29|6.77|c','HAM|Hamburg|53.63|9.99|cs','STR|Stuttgart|48.69|9.22|c','CGN|Cologne Bonn|50.87|7.14|cs']],
['US','United States','NA',['JFK|New York|40.64|-73.78|cs','LAX|Los Angeles|33.94|-118.41|bc','ORD|Chicago|41.98|-87.9|c','SFO|San Francisco|37.62|-122.38|cs','MIA|Miami|25.8|-80.29|bc','ATL|Atlanta|33.64|-84.43|c','SEA|Seattle|47.45|-122.31|cn','DFW|Dallas|32.9|-97.04|c','IAD|Washington|38.95|-77.46|cs','BOS|Boston|42.36|-71.01|cs','MCO|Orlando|28.43|-81.31|c']],
['CA','Canada','NA',['YYZ|Toronto|43.68|-79.63|c','YVR|Vancouver|49.19|-123.18|cn','YUL|Montreal|45.47|-73.74|cs','YYC|Calgary|51.13|-114.01|n']],
['MX','Mexico','NA',['MEX|Mexico City|19.44|-99.07|cs','CUN|Cancún|21.04|-86.87|bs']],
['BR','Brazil','SA',['GRU|São Paulo|-23.43|-46.47|c','GIG|Rio de Janeiro|-22.81|-43.25|bcs']],
['AR','Argentina','SA',['EZE|Buenos Aires|-34.82|-58.54|cs']],
['CL','Chile','SA',['SCL|Santiago|-33.39|-70.79|cn']],
['CO','Colombia','SA',['BOG|Bogotá|4.7|-74.15|cs']],
['PE','Peru','SA',['LIM|Lima|-12.02|-77.11|cs']],
['GB','United Kingdom','EU',['LHR|London Heathrow|51.47|-0.45|cs','LGW|London Gatwick|51.15|-0.18|cs','MAN|Manchester|53.35|-2.27|c','EDI|Edinburgh|55.95|-3.36|cs']],
['IE','Ireland','EU',['DUB|Dublin|53.42|-6.27|cs']],
['FR','France','EU',['CDG|Paris|49.01|2.55|cs','NCE|Nice|43.66|7.22|bc','LYS|Lyon|45.73|5.08|c']],
['NL','Netherlands','EU',['AMS|Amsterdam|52.31|4.76|cs']],
['BE','Belgium','EU',['BRU|Brussels|50.9|4.48|cs']],
['ES','Spain','EU',['MAD|Madrid|40.47|-3.56|cs','BCN|Barcelona|41.3|2.08|bcs','PMI|Palma de Mallorca|39.55|2.74|b','AGP|Málaga|36.67|-4.5|bc','TFS|Tenerife South|28.04|-16.57|bn','LPA|Gran Canaria|27.93|-15.39|b']],
['PT','Portugal','EU',['LIS|Lisbon|38.77|-9.13|cs','OPO|Porto|41.24|-8.68|cs','FAO|Faro|37.01|-7.97|b','FNC|Madeira|32.69|-16.77|n']],
['IT','Italy','EU',['FCO|Rome|41.8|12.25|cs','MXP|Milan|45.63|8.72|c','VCE|Venice|45.5|12.35|cs']],
['CH','Switzerland','EU',['ZRH|Zurich|47.46|8.55|cn','GVA|Geneva|46.24|6.11|cn']],
['AT','Austria','EU',['VIE|Vienna|48.11|16.57|cs']],
['GR','Greece','EU',['ATH|Athens|37.94|23.94|cs','HER|Heraklion (Crete)|35.34|25.18|bs','RHO|Rhodes|36.41|28.09|bs']],
['CY','Cyprus','EU',['LCA|Larnaca|34.88|33.62|bs','PFO|Paphos|34.72|32.49|bs']],
['MT','Malta','EU',['MLA|Malta|35.86|14.48|bs']],
['HR','Croatia','EU',['SPU|Split|43.54|16.3|bs','DBV|Dubrovnik|42.56|18.27|bs']],
['TR','Turkey','EU',['IST|Istanbul|41.26|28.74|cs','AYT|Antalya|36.9|30.8|bs']],
['SE','Sweden','EU',['ARN|Stockholm|59.65|17.92|cs']],
['NO','Norway','EU',['OSL|Oslo|60.19|11.1|cn']],
['DK','Denmark','EU',['CPH|Copenhagen|55.62|12.65|cs']],
['FI','Finland','EU',['HEL|Helsinki|60.32|24.96|cn']],
['PL','Poland','EU',['WAW|Warsaw|52.17|20.97|c','KRK|Kraków|50.08|19.78|cs']],
['CZ','Czechia','EU',['PRG|Prague|50.1|14.26|cs']],
['HU','Hungary','EU',['BUD|Budapest|47.44|19.26|cs']],
['IN','India','AS',['DEL|Delhi|28.56|77.1|cs','BOM|Mumbai|19.09|72.87|c','BLR|Bengaluru|13.2|77.71|c','MAA|Chennai|12.99|80.17|cs','HYD|Hyderabad|17.24|78.43|cs','COK|Kochi|10.15|76.4|bn','CCU|Kolkata|22.65|88.45|cs','GOI|Goa|15.38|73.83|b']],
['LK','Sri Lanka','AS',['CMB|Colombo|7.18|79.88|bn']],
['NP','Nepal','AS',['KTM|Kathmandu|27.7|85.36|ns']],
['BD','Bangladesh','AS',['DAC|Dhaka|23.84|90.4|c']],
['PK','Pakistan','AS',['KHI|Karachi|24.91|67.16|c','LHE|Lahore|31.52|74.4|cs']],
['MV','Maldives','AS',['MLE|Malé|4.19|73.53|b']],
['AE','United Arab Emirates','AS',['DXB|Dubai|25.25|55.36|bc','AUH|Abu Dhabi|24.43|54.65|bc']],
['QA','Qatar','AS',['DOH|Doha|25.27|51.61|c']],
['SA','Saudi Arabia','AS',['RUH|Riyadh|24.96|46.7|c','JED|Jeddah|21.68|39.16|c']],
['CN','China','AS',['PEK|Beijing|40.08|116.58|cs','PVG|Shanghai|31.14|121.81|cs','CAN|Guangzhou|23.39|113.3|c']],
['HK','Hong Kong','AS',['HKG|Hong Kong|22.31|113.91|cs']],
['JP','Japan','AS',['HND|Tokyo|35.55|139.78|cs','KIX|Osaka|34.43|135.24|cs']],
['KR','South Korea','AS',['ICN|Seoul|37.46|126.44|cs']],
['TW','Taiwan','AS',['TPE|Taipei|25.08|121.23|cs']],
['SG','Singapore','AS',['SIN|Singapore|1.36|103.99|cs']],
['MY','Malaysia','AS',['KUL|Kuala Lumpur|2.75|101.71|c']],
['TH','Thailand','AS',['BKK|Bangkok|13.69|100.75|cs','HKT|Phuket|8.11|98.32|b']],
['VN','Vietnam','AS',['SGN|Ho Chi Minh City|10.82|106.66|cs','HAN|Hanoi|21.22|105.81|cs']],
['ID','Indonesia','AS',['CGK|Jakarta|-6.13|106.66|c','DPS|Bali|-8.75|115.17|bn']],
['PH','Philippines','AS',['MNL|Manila|14.51|121.02|c']],
['AU','Australia','OC',['SYD|Sydney|-33.95|151.18|bcs','MEL|Melbourne|-37.67|144.84|c','BNE|Brisbane|-27.38|153.12|b','PER|Perth|-31.94|115.97|b']],
['NZ','New Zealand','OC',['AKL|Auckland|-37.01|174.79|cn','CHC|Christchurch|-43.49|172.53|n']],
['FJ','Fiji','OC',['NAN|Nadi|-17.76|177.44|b']],
['ZA','South Africa','AF',['JNB|Johannesburg|-26.14|28.25|cn','CPT|Cape Town|-33.97|18.6|bcn']],
['EG','Egypt','AF',['CAI|Cairo|30.12|31.41|s','HRG|Hurghada|27.18|33.8|b','SSH|Sharm el-Sheikh|27.98|34.39|b']],
['MA','Morocco','AF',['CMN|Casablanca|33.37|-7.59|c','RAK|Marrakesh|31.61|-8.04|cs','AGA|Agadir|30.33|-9.41|b']],
['KE','Kenya','AF',['NBO|Nairobi|-1.32|36.93|n']],
['NG','Nigeria','AF',['LOS|Lagos|6.58|3.32|c']],
['ET','Ethiopia','AF',['ADD|Addis Ababa|8.98|38.8|s']],
['GH','Ghana','AF',['ACC|Accra|5.61|-0.17|c']],
['TZ','Tanzania','AF',['ZNZ|Zanzibar|-6.22|39.22|b']],
['MU','Mauritius','AF',['MRU|Mauritius|-20.43|57.68|b']]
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
  ['beach', 'Beach', 'b'], ['city', 'City break', 'c'], ['sights', 'Sightseeing', 's'], ['nature', 'Nature', 'n'],
  ['warm', 'Warm weather', null], ['pool', 'Pool', null], ['mixed', 'Mixed / no preference', '']
];

const data = { CONT, C, byIso, ALL, byCode, CITY, CURS, CURBY, AIR, ALN, EXPERIENCES };
if (typeof module === 'object' && module.exports) module.exports = data; else root.FFDATA = data;
})(typeof window !== 'undefined' ? window : globalThis);
