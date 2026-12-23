"""Places worth a pin: id | name | kind | x, z of the thing itself | streets where a car would stop for it, best first (empty: whatever is nearest).
Positions are OpenStreetMap's, moved into world space. Neighbourhood centres, subway stations and the places of the missions (data/missions/places.json) are added by global.py."""

PLACES = """
cn-tower | CN Tower | landmark | -734,920 | Bremner Boulevard, Front Street West
royal-york | Royal York Hotel | landmark | -182,696 | Front Street West
city-hall | City Hall | landmark | -162,-91 | Queen Street West, Bay Street
old-city-hall | Old City Hall | landmark | -5,-30 | Bay Street
osgoode-hall | Osgoode Hall | landmark | -314,-58 | Queen Street West, University Avenue
legislature | Ontario Legislature | landmark | -530,-1270 | Queen's Park Crescent West, Queen's Park Crescent East
university-college | University College | landmark | -782,-1458 | King's College Circle, St. George Street
robarts-library | Robarts Library | landmark | -1006,-1694 | St. George Street, Harbord Street
first-canadian-place | First Canadian Place | landmark | -122,389 | King Street West
td-centre | Toronto-Dominion Centre | landmark | -170,564 | Wellington Street West
scotia-plaza | Scotia Plaza | landmark | 66,358 | King Street West
commerce-court | Commerce Court | landmark | 74,520 | Wellington Street West, King Street West
brookfield-place | Brookfield Place | landmark | 100,666 | Bay Street, Yonge Street
flatiron | The Flatiron | landmark | 448,592 | Front Street East, Wellington Street East
st-james-cathedral | St. James Cathedral | landmark | 530,385 | King Street East, Church Street
st-michaels-cathedral | St. Michael's Cathedral | landmark | 400,-235 | Church Street, Shuter Street
eaton-centre | Eaton Centre | landmark | 130,-150 | Yonge Street
sankofa-square | Sankofa Square | landmark | 227,-368 | Yonge Street, Dundas Street East
casa-loma | Casa Loma | landmark | -1342,-3372 | Austin Terrace
roundhouse | The Roundhouse | landmark | -645,1135 | Bremner Boulevard, Lower Simcoe Street
redpath | Redpath Sugar | landmark | 556,1292 | Queens Quay East
fort-york | Fort York | landmark | -2104,943 | Fort York Boulevard
princes-gates | The Princes' Gates | landmark | -2713,1239 | Princes' Boulevard, Strachan Avenue
cinesphere | The Cinesphere | landmark | -3397,1789 | Remembrance Drive, Lake Shore Boulevard West
the-well | The Well | landmark | -1391,676 | Front Street West, Wellington Street West
don-jail | The Old Don Jail | landmark | 2540,-960 | Broadview Avenue, Gerrard Street East
maple-leaf-gardens | Maple Leaf Gardens | landmark | 408,-1008 | Carlton Street
hockey-hall-of-fame | Hockey Hall of Fame | culture | 159,678 | Yonge Street, Front Street West
rom | Royal Ontario Museum | culture | -533,-1931 | Queen's Park, Bloor Street West
ago | Art Gallery of Ontario | culture | -806,-381 | Dundas Street West
ocad | OCAD University | culture | -714,-204 | McCaul Street
bata-shoe-museum | Bata Shoe Museum | culture | -973,-2004 | Bloor Street West
gardiner-museum | Gardiner Museum | culture | -402,-1940 | Queen's Park
roy-thomson-hall | Roy Thomson Hall | culture | -552,511 | King Street West, Simcoe Street
royal-alex | Royal Alexandra Theatre | culture | -623,395 | King Street West
princess-of-wales | Princess of Wales Theatre | culture | -758,394 | King Street West
lightbox | The Lightbox | culture | -856,394 | King Street West
opera-house | Four Seasons Centre | culture | -368,94 | University Avenue, Queen Street West
massey-hall | Massey Hall | culture | 254,-121 | Victoria Street, Shuter Street
koerner-hall | Koerner Hall | culture | -645,-1956 | Bloor Street West
lees-palace | Lee's Palace | culture | -1747,-2011 | Bloor Street West
horseshoe-tavern | Horseshoe Tavern | culture | -1212,31 | Queen Street West
el-mocambo | El Mocambo | culture | -1275,-970 | Spadina Avenue
harbourfront-centre | Harbourfront Centre | culture | -521,1399 | Queens Quay West
aquarium | The Aquarium | culture | -666,954 | Bremner Boulevard
amphitheatre | Ontario Place Amphitheatre | culture | -3316,1693 | Lake Shore Boulevard West
reference-library | Toronto Reference Library | culture | 198,-2198 | Yonge Street
spadina-house | Spadina House | culture | -1218,-3435 | Austin Terrace, Spadina Road
graffiti-alley | Graffiti Alley | culture | -1560,92 | Rush Lane
rogers-centre | Rogers Centre | sport | -923,957 | Bremner Boulevard, Blue Jays Way
scotiabank-arena | Scotiabank Arena | sport | -115,1001 | Bremner Boulevard, Bay Street
bmo-field | BMO Field | sport | -3471,1185 | Princes' Boulevard
coliseum | The Coliseum | sport | -3103,993 | Princes' Boulevard, Manitoba Drive
varsity-stadium | Varsity Stadium | sport | -747,-1967 | Bloor Street West, Devonshire Place
trinity-bellwoods-park | Trinity Bellwoods Park | park | -2718,-259 | Crawford Street, Dundas Street West
christie-pits-park | Christie Pits Park | park | -2670,-2215 | Christie Street, Crawford Street
grange-park | Grange Park | park | -834,-264 | Beverley Street, Grange Avenue
hto-park | HTO Park | park | -983,1398 | Queens Quay West
music-garden | Toronto Music Garden | park | -1370,1360 | Queens Quay West
coronation-park | Coronation Park | park | -2418,1333 | Lake Shore Boulevard West
trillium-park | Trillium Park | park | -2972,1829 | Remembrance Drive, Lake Shore Boulevard West
sugar-beach | Sugar Beach | park | 852,1282 | Queens Quay East
sherbourne-common | Sherbourne Common | park | 1059,1172 | Queens Quay East
corktown-common | Corktown Common | park | 2289,507 | Bayview Avenue, Lower River Street
underpass-park | Underpass Park | park | 2041,209 | Lower River Street, St. Lawrence Street
berczy-park | Berczy Park | park | 374,604 | Front Street East, Wellington Street East
st-james-park | St. James Park | park | 591,352 | King Street East, Adelaide Street East
moss-park | Moss Park | park | 936,-81 | Sherbourne Street, Queen Street East
allan-gardens | Allan Gardens | park | 814,-840 | Carlton Street, Sherbourne Street
regent-park | Regent Park | park | 1789,-463 | Dundas Street East, Sumach Street
alexandra-park | Alexandra Park | park | -1770,-315 | Dundas Street West, Bathurst Street
bickford-park | Bickford Park | park | -2595,-1811 | Grace Street, Harbord Street
riverdale-park-west | Riverdale Park West | park | 2030,-1001 | Sumach Street, Carlton Street
riverdale-farm | Riverdale Farm | park | 1996,-1099 | Winchester Street, Sumach Street
canoe-landing | Canoe Landing Park | park | -1571,1067 | Fort York Boulevard
queens-park-north | Queen's Park North | park | -460,-1688 | Queen's Park Crescent East, Queen's Park Crescent West
yorkville-park | Village of Yorkville Park | park | -259,-2106 | Cumberland Street
st-lawrence-market | St. Lawrence Market | food | 658,610 | Front Street East
kensington-market | Kensington Market | food | -1513,-640 | Augusta Avenue
chinatown | Spadina Chinatown | food | -1255,-540 | Spadina Avenue
little-italy | College Street, Little Italy | food | -2650,-1010 | College Street
koreatown | Koreatown | food | -2350,-2010 | Bloor Street West
annex-strip | Bloor Street, the Annex | food | -1650,-2010 | Bloor Street West
ossington-strip | The Ossington Strip | food | -3110,-250 | Ossington Avenue
queen-west-strip | Queen Street West | food | -1000,52 | Queen Street West
restaurant-row | Restaurant Row | food | -930,400 | King Street West
baldwin-village | Baldwin Village | food | -770,-620 | Baldwin Street
dundas-west-strip | Dundas West | food | -3500,-410 | Dundas Street West
harbord-strip | Harbord Street | food | -1550,-1600 | Harbord Street
church-street-village | Church Street, the Village | food | 500,-1500 | Church Street
yorkville-avenue | Yorkville Avenue | food | -150,-2170 | Yorkville Avenue
east-chinatown | East Chinatown | food | 2640,-740 | Broadview Avenue, Gerrard Street East
parliament-strip | Parliament Street, Cabbagetown | food | 1427,-900 | Parliament Street
distillery | The Distillery | food | 1639,728 | Mill Street, Cherry Street
stackt | Container Market | food | -1987,757 | Bathurst Street
broadview-lookout | Broadview Lookout | view | 2650,-1250 | Broadview Avenue
polson-pier | Polson Pier | view | 1919,1776 | Polson Street
baldwin-steps | The Baldwin Steps | view | -1290,-3270 | Davenport Road, Spadina Road
viaduct | Prince Edward Viaduct | view | 2150,-2110 | Bloor Street East, Danforth Avenue
harbour-view | York Street Slip | view | -340,1390 | Queens Quay West
gardiner-skyline | Gardiner Skyline | view | -1000,1160 | Gardiner Expressway
"""
