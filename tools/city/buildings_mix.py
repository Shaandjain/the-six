"""What stands where in Toronto when nothing is known about a building: families of buildings, their mix per part of town, the shopping streets, and buildings that people would miss.
Tables from docs/research/facades.md (2.4, 2.5, 13). A mix is a target share, form classes: T from 30 m, M 13 to 30 m, S on a shopping street, B more than 620 m2, R everything else."""

import re
import numpy as np

# family: (repo classes, first and last year it was built)
FAMILY = dict(
    F01=('glass_condo', 1998, 2030),
    F02=('glass_office', 1975, 2030),
    F03=('black_steel', 1962, 1978),
    F04=('precast_office', 1955, 1998),
    F05=('slab_apartment', 1953, 1985),
    F06=('warehouse', 1880, 1932),
    F07=('shop_row', 1840, 1932),
    F08=('bay_gable', 1870, 1907),
    F09=('foursquare', 1899, 1935),
    F10=('institutional_stone', 1840, 1937),
    F11=('limestone_bank', 1885, 1938),
    F12=('institutional_modern', 1955, 1992),
    F13=('midrise_condo', 1995, 2030),
    F14=('modern_retail', 1965, 2030),
    F15=('parking', 1955, 1995),
    F16=('industrial', 1890, 2030),
    F17=('hospital', 1950, 2030),
    F18=('small_office', 1940, 1995),
    F19=('walkup', 1900, 1965),
    F20=('laneway_garage', 1880, 2030),
    F21=('cottage', 1835, 1895),
    F22=('townhouse', 1962, 2030),
)

# area ; boxes x0,z0,x1,z1, the first that contains the centre wins ; form class family:share ...
MIX = """
Queen West ; -4500,2,-440,98 ; T 13:.50 01:.35 04:.05 17:.05 12:.05 ; M 07:.42 13:.26 06:.08 18:.08 17:.06 10:.05 12:.03 04:.02 ; S 07:.76 18:.10 14:.05 08:.04 11:.03 10:.01 16:.01 ; R 07:.45 08:.25 21:.15 18:.10 22:.05 ; B 14:.28 18:.24 06:.16 10:.12 12:.12 17:.08
Chinatown ; -1335,-1021,-1180,2 -1258,-485,-880,-380 ; T 12:.30 13:.30 05:.20 04:.20 ; M 07:.35 18:.20 06:.15 12:.10 13:.10 04:.05 10:.05 ; S 07:.66 18:.20 08:.08 14:.04 11:.02 ; R 08:.50 21:.25 07:.15 22:.10 ; B 18:.45 14:.20 12:.15 10:.10 06:.10
St James Town ; 995,-2020,1450,-1406 ; T 05:.92 01:.08 ; M 05:.60 19:.40 ; S 18:.60 07:.40 ; R 08:.40 22:.30 14:.20 19:.10 ; B 18:.40 14:.30 15:.30
Distillery ; 1437,585,1842,800 ; T 01:.90 13:.10 ; M 06:1 ; S 06:1 ; R 06:1 ; B 06:1
CityPlace ; -1900,800,-1035,1290 ; T 01:.94 13:.04 02:.02 ; M 13:.50 01:.28 17:.14 15:.04 02:.04 ; S 14:1 ; R 22:.60 14:.40 ; B 14:.60 17:.40
University Avenue ; -565,-990,-330,745 ; T 04:.42 02:.17 17:.14 12:.10 11:.09 01:.08 ; M 04:.30 12:.15 17:.15 11:.12 02:.10 10:.06 13:.06 06:.06 ; S 14:1 ; R 14:.50 18:.30 10:.20 ; B 14:.36 17:.18 10:.14 12:.14 15:.12 16:.06
South Core ; -1035,745,250,1080 ; T 01:.45 02:.45 04:.10 ; M 02:.40 12:.18 15:.17 13:.15 04:.10 ; S 14:1 ; R 14:.80 18:.20 ; B 14:.50 15:.25 12:.25
Harbourfront ; -2680,1290,230,2100 -1035,1080,230,2100 230,860,1500,2100 ; T 01:.62 12:.12 04:.10 02:.08 05:.04 13:.04 ; M 13:.36 12:.15 16:.12 04:.11 02:.10 11:.08 15:.08 ; S 14:.70 18:.30 ; R 22:.45 14:.35 16:.20 ; B 16:.44 14:.26 12:.16 17:.14
Exhibition ; -4500,860,-2680,2300 -2680,1240,-1900,2300 ; T 02:.50 04:.50 ; M 11:.35 16:.35 12:.20 02:.10 ; S 14:1 ; R 16:.50 11:.25 14:.15 10:.10 ; B 16:.52 11:.26 12:.22
Fort York ; -2680,790,-1900,1240 ; T 01:.85 13:.15 ; M 13:1 ; S 14:1 ; R 22:.45 14:.30 16:.25 ; B 14:.50 17:.30 16:.20
Liberty Village ; -4000,397,-2677,860 ; T 01:.85 13:.12 02:.03 ; M 06:.42 13:.38 16:.08 02:.05 15:.04 18:.03 ; S 07:.40 06:.30 14:.30 ; R 22:.70 06:.18 16:.12 ; B 06:.46 16:.30 18:.14 14:.10
Financial District ; -440,52,250,745 ; T 01:.07 02:.31 03:.10 04:.34 11:.13 12:.02 06:.03 ; M 11:.34 04:.18 02:.12 06:.12 07:.10 12:.05 15:.04 10:.03 18:.02 ; S 14:.45 11:.35 07:.20 ; R 14:.55 11:.25 18:.20 ; B 14:.36 17:.18 10:.14 12:.14 15:.12 16:.06
Entertainment District ; -1258,98,-440,800 -1900,98,-1258,800 ; T 01:.62 02:.13 04:.08 06:.07 13:.07 05:.01 11:.01 12:.01 ; M 06:.47 13:.18 07:.08 18:.05 02:.06 04:.05 12:.03 15:.04 10:.02 11:.02 ; S 07:.52 06:.20 18:.10 14:.10 08:.08 ; R 21:.34 08:.24 06:.18 22:.14 18:.10 ; B 14:.26 06:.26 18:.16 15:.10 10:.08 17:.08 12:.06
Niagara ; -3200,98,-1900,800 ; T 01:.55 13:.42 05:.03 ; M 13:.45 06:.30 16:.08 19:.07 05:.05 10:.05 ; S 07:.40 08:.30 18:.20 14:.10 ; R 21:.38 08:.30 22:.25 06:.04 09:.03 ; B 06:.34 16:.26 18:.16 17:.12 14:.12
Parkdale edge ; -4500,98,-3200,397 -4500,397,-4000,860 ; T 01:.62 13:.35 05:.03 ; M 13:.55 05:.15 19:.15 06:.15 ; S 07:.40 18:.40 14:.10 16:.10 ; R 08:.35 22:.35 21:.15 09:.15 ; B 16:.40 18:.30 06:.15 17:.15
Kensington ; -1895,-1021,-1335,2 ; T 05:.45 17:.35 13:.15 12:.05 ; M 07:.20 17:.17 05:.14 13:.13 10:.10 18:.10 19:.07 06:.05 12:.04 ; S 08:.45 07:.25 18:.22 16:.03 14:.03 10:.02 ; R 08:.50 21:.30 22:.10 19:.04 09:.03 18:.03 ; B 16:.24 10:.18 12:.16 18:.16 06:.12 17:.08 14:.06
U of T ; -1258,-2030,-330,-990 -330,-2030,-90,-1400 ; T 12:.35 17:.30 05:.10 01:.10 13:.10 04:.05 ; M 10:.44 17:.25 12:.15 11:.06 13:.05 19:.05 ; S 07:.40 08:.40 18:.10 10:.10 ; R 08:.45 17:.16 10:.16 09:.13 21:.05 22:.05 ; B 10:.42 17:.26 12:.24 11:.08
Discovery District ; -720,-990,-64,-404 -330,-1400,-64,-990 ; T 17:.55 04:.15 02:.10 01:.08 05:.07 12:.05 ; M 17:.42 04:.16 12:.11 10:.08 11:.08 15:.05 13:.05 06:.05 ; S 07:.50 08:.30 18:.20 ; R 08:.45 18:.20 17:.20 10:.15 ; B 17:.50 10:.20 12:.20 14:.10
Grange/McCaul ; -1180,-990,-64,52 ; T 05:.35 01:.20 13:.15 12:.15 17:.10 04:.05 ; M 05:.18 13:.15 17:.13 12:.12 10:.12 06:.10 07:.08 19:.07 18:.05 ; S 07:.42 08:.33 18:.20 14:.05 ; R 08:.50 21:.32 22:.12 19:.06 ; B 16:.24 10:.18 12:.16 18:.16 06:.12 17:.08 14:.06
Yorkville ; -457,-2720,300,-2020 ; T 01:.50 04:.16 05:.14 13:.08 12:.05 02:.05 11:.02 ; M 13:.28 04:.15 07:.15 10:.10 05:.08 18:.08 12:.07 19:.05 11:.04 ; S 08:.35 14:.25 07:.22 18:.15 11:.03 ; R 08:.42 21:.22 22:.22 09:.08 19:.06 ; B 14:.34 10:.20 17:.16 12:.16 18:.14
Annex ; -1895,-3000,-457,-2030 -1895,-2030,-1258,-1021 ; T 05:.80 12:.08 13:.07 01:.05 ; M 19:.30 08:.22 05:.18 10:.12 13:.08 12:.05 18:.05 ; S 07:.58 08:.17 18:.15 14:.05 16:.03 11:.02 ; R 08:.52 09:.27 22:.08 19:.06 21:.05 10:.02 ; B 10:.26 16:.20 12:.18 18:.18 17:.10 06:.08
Yonge corridor ; -90,-2020,330,52 ; T 01:.58 04:.15 05:.12 02:.07 12:.04 11:.02 13:.02 ; M 07:.35 04:.12 13:.12 12:.08 11:.08 05:.07 18:.06 19:.05 15:.05 02:.02 ; S 07:.72 18:.14 14:.10 11:.04 ; R 08:.35 07:.20 21:.20 18:.13 22:.12 ; B 14:.34 18:.24 12:.14 10:.14 15:.14
Church-Wellesley ; 330,-2020,995,-956 ; T 05:.45 01:.40 13:.06 04:.05 12:.02 11:.02 ; M 19:.28 05:.25 13:.12 07:.10 10:.07 12:.06 04:.06 18:.03 15:.03 ; S 07:.50 18:.22 08:.20 14:.08 ; R 08:.45 22:.16 21:.14 09:.10 19:.10 18:.05 ; B 16:.24 10:.18 12:.16 18:.16 06:.12 17:.08 14:.06
Garden District ; 330,-956,1315,52 ; T 01:.40 05:.30 12:.10 13:.08 04:.07 17:.05 ; M 13:.16 12:.14 05:.12 07:.12 17:.10 06:.10 19:.10 10:.08 15:.04 04:.04 ; S 07:.52 18:.25 08:.12 14:.06 06:.03 11:.02 ; R 08:.42 21:.30 22:.15 19:.08 09:.03 18:.02 ; B 16:.24 10:.18 12:.16 18:.16 06:.12 17:.08 14:.06
Cabbagetown ; 995,-1406,2200,-707 1315,-956,1428,-404 ; T 05:.90 13:.10 ; M 05:.25 19:.25 08:.20 10:.18 13:.12 ; S 07:.62 18:.20 08:.12 14:.04 11:.02 ; R 08:.48 21:.32 22:.11 09:.06 19:.03 ; B 10:.26 16:.20 12:.18 18:.18 17:.10 06:.08
Regent Park ; 1315,-707,2200,52 ; T 13:.50 01:.35 05:.15 ; M 13:.60 05:.13 17:.12 19:.05 10:.05 12:.05 ; S 07:.60 18:.25 14:.08 16:.04 08:.03 ; R 22:.65 21:.15 08:.15 19:.05 ; B 17:.34 14:.24 10:.18 18:.14 16:.10
St Lawrence ; 250,52,1319,860 ; T 01:.38 13:.27 04:.13 02:.08 05:.05 06:.04 12:.03 11:.02 ; M 06:.28 13:.33 07:.13 04:.06 15:.05 18:.04 10:.04 12:.04 11:.03 ; S 07:.45 06:.35 18:.12 14:.08 ; R 22:.45 06:.15 21:.15 08:.15 18:.10 ; B 14:.28 06:.24 15:.14 17:.12 12:.12 10:.10
Corktown ; 1319,52,1830,585 ; T 13:.50 01:.50 ; M 13:.50 06:.30 10:.10 16:.10 ; S 07:.60 08:.15 18:.15 06:.05 16:.05 ; R 21:.62 08:.18 22:.12 06:.05 18:.03 ; B 16:.40 06:.24 10:.18 18:.18
West Don Lands ; 1319,330,2300,860 1830,52,2300,860 ; T 13:.70 01:.30 ; M 13:.80 17:.10 06:.05 16:.05 ; S 07:.50 14:.30 18:.20 ; R 21:.50 22:.40 16:.10 ; B 17:.40 16:.30 06:.30
Trinity Bellwoods ; -3440,-551,-1895,2 ; T 13:.70 05:.30 ; M 13:.30 10:.20 19:.20 05:.10 06:.10 07:.10 ; S 07:.74 18:.12 08:.06 14:.05 16:.02 11:.01 ; R 08:.48 21:.17 09:.17 22:.13 18:.05 ; B 10:.26 16:.20 12:.18 18:.18 17:.10 06:.08
Little Italy ; -3110,-1620,-1895,-551 ; T 05:.60 13:.20 17:.20 ; M 19:.25 10:.25 13:.15 05:.15 07:.15 06:.05 ; S 07:.68 18:.17 08:.09 14:.04 11:.02 ; R 09:.40 08:.31 22:.12 21:.10 18:.04 19:.03 ; B 10:.26 16:.20 12:.18 18:.18 17:.10 06:.08
Palmerston/Seaton ; -3110,-3000,-1895,-1620 ; T 05:.70 13:.30 ; M 19:.30 10:.22 05:.18 13:.15 07:.10 08:.05 ; S 07:.55 18:.18 08:.18 16:.05 14:.04 ; R 09:.42 08:.33 21:.10 22:.10 19:.03 18:.02 ; B 10:.26 16:.20 12:.18 18:.18 17:.10 06:.08
Dufferin Grove/Dovercourt ; -4500,-3100,-3110,2 ; T 05:.55 13:.35 01:.10 ; M 13:.26 05:.20 19:.20 10:.14 07:.10 06:.10 ; S 07:.60 18:.20 08:.10 16:.06 14:.04 ; R 09:.45 08:.25 21:.15 22:.10 18:.05 ; B 10:.26 16:.20 12:.18 18:.18 17:.10 06:.08
Davenport north ; -4500,-4000,-457,-3000 ; T 05:.60 13:.40 ; M 13:.30 05:.25 19:.20 10:.13 06:.12 ; S 07:.45 18:.25 16:.13 08:.12 14:.05 ; R 09:.52 21:.20 22:.13 08:.10 18:.05 ; B 16:.30 10:.20 18:.20 12:.16 06:.14
Rosedale/Summerhill ; -457,-4000,2300,-2020 1450,-2020,2300,-1406 ; T 05:.50 01:.40 13:.10 ; M 05:.30 19:.25 13:.25 10:.12 08:.08 ; S 07:.70 14:.15 18:.15 ; R 09:.55 08:.18 22:.15 21:.07 19:.05 ; B 10:.26 16:.20 12:.18 18:.18 17:.10 06:.08
Riverside/Leslieville ; 2200,-4000,3400,860 ; T 05:.70 13:.20 01:.10 ; M 13:.26 19:.24 05:.20 10:.14 06:.12 07:.04 ; S 07:.68 18:.16 08:.06 16:.05 14:.05 ; R 09:.35 08:.28 21:.22 22:.12 18:.03 ; B 10:.22 16:.24 18:.20 06:.14 12:.12 17:.08
Port Lands ; 1500,860,4000,3000 ; T 16:1 ; M 16:.80 12:.20 ; S 16:1 ; R 16:.80 18:.20 ; B 16:.85 12:.15
"""
# streets with shops: axis and ranges
SHOPPING = """
Queen Street West x -3960..-480 | Queen Street East x 180..700 1000..1150 1280..1580 2200..2760 | King Street West x -3000..-2850 -2350..-750 | King Street East x 250..450 700..1320 1600..1700
Dundas Street West x -4000..-2980 -2760..-950 -800..170 | Dundas Street East x 180..650 850..1000 | College Street x -4000..-3840 -3600..-1150 | Carlton Street x 180..460 1300..1500
Bloor Street West x -3960..-1250 -600..160 | Bloor Street East x 160..450 | Harbord Street x -1900..-1280 | Dupont Street x -1300..-850 | Gerrard Street East x 450..600 1350..1500 2450..2760
Gerrard Street West x -190..170 | Wellesley Street East x 165..500 | Front Street East x 180..900 | Baldwin Street x -1560..-1250 -900..-690 | Yorkville Avenue x -450..0 | Cumberland Street x -450..50
Elm Street x -190..170 | Danforth Avenue x 2450..2760 | Yonge Street z -3250..-2200 -2020..0 50..650 | Spadina Avenue z -1050..420
Bathurst Street z -3000..-2800 -2250..-1900 -1100..-950 -640..-460 -60..160 | Ossington Avenue z -2100..-1960 -1240..-1080 -640..60 | Dovercourt Road z -2100..-1950
Parliament Street z -1450..-640 -500..-300 -150..60 | Church Street z -2000..-1850 -1720..-950 50..750 | Augusta Avenue z -1050..-430 | Kensington Avenue z -740..-400 | Avenue Road z -2750..-2450
Broadview Avenue z -2050..-1900 -760..-340 0..80 | Christie Street z -2100..-1990 | John Street z -50..500 | Sherbourne Street z -2050..-1880 50..450 | Portland Street z 0..560
"""

# x, z of the address: class, era and what else is known. Seen in photos or well known; no landmarks here.
PINS = [
    (458, -298, 'glass_condo', 7, 'metal_panel'),
    (-108, 192, 'glass_condo', 7),
    (-1811, 1083, 'glass_condo', 7),
    (-1761, 1052, 'glass_condo', 7),
    (-1161, 1042, 'glass_condo', 6),
    (-1343, 1031, 'glass_condo', 7),
    (-1165, 761, 'glass_condo', 6),
    (199, -1994, 'glass_condo', 7),
    (82, -1954, 'podium_condo', 7, 'precast'),
    (370, -1876, 'glass_condo', 7),
    (101, -510, 'glass_condo', 7),
    (-1060, -984, 'podium_condo', 7, 'dark_brick'),
    (159, 466, 'podium_condo', 6, 'limestone'),
    (-245, 624, 'glass_office', 6),
    (124, 465, 'black_steel', 4, 'dark_metal'),
    (194, -790, 'precast_office', 5, 'precast'),
    (131, -2047, 'precast_office', 5, 'precast'),
    (8, -1035, 'precast_office', 5, 'granite'),
    (-607, -2205, 'slab_apartment', 4, 'concrete'),
    (197, -950, 'slab_apartment', 5, 'precast'),
    (-1436, -2355, 'slab_apartment', 4, 'concrete'),
    (-1046, -2232, 'slab_apartment', 4, 'concrete'),
    (-887, -2194, 'slab_apartment', 4),
    (392, -1201, 'slab_apartment', 4),
    (317, -1199, 'slab_apartment', 4),
    (368, -1248, 'slab_apartment', 4),
    (319, -1672, 'slab_apartment', 5),
    (409, -1741, 'slab_apartment', 5),
    (1107, -1487, 'slab_apartment', 4),
    (1289, -1551, 'slab_apartment', 4),
    (1388, -1583, 'slab_apartment', 4),
    (1261, -1767, 'slab_apartment', 4),
    (1035, -64, 'slab_apartment', 4),
    (1042, -202, 'slab_apartment', 4),
    (-1513, -263, 'slab_apartment', 4),
    (-6, -1998, 'slab_apartment', 5, 'concrete'),
    (-1202, 676, 'warehouse', 3),
    (-1292, 311, 'warehouse', 3),
    (-1229, 357, 'warehouse', 2),
    (-1293, 258, 'warehouse', 3),
    (-1291, 231, 'warehouse', 2),
    (-1229, 258, 'warehouse', 3, 'buff_brick'),
    (-1225, 207, 'warehouse', 2),
    (-941, 265, 'warehouse', 2),
    (-1151, 253, 'warehouse', 2),
    (-1326, 310, 'warehouse', 2),
    (-1133, 128, 'warehouse', 2),
    (-3477, 592, 'warehouse', 2),
    (-3300, 634, 'warehouse', 1),
    (-3836, 519, 'warehouse', 1),
    (-834, 454, 'shop_row', 0, 'mansard'),
    (-1129, 450, 'shop_row', 0, 'mansard'),
    (147, -1269, 'shop_row', 0, 'mansard'),
    (145, -1434, 'shop_row', 0, 'mansard'),
    (-3083, -1133, 'shop_row', 2),
    (-1145, 76, 'shop_row', 1),
    (-1468, -461, 'bay_gable', 1),
    (-1249, -2124, 'annex_house', 1),
    (-2076, -1228, 'foursquare', 2),
    (-1872, -1056, 'limestone_bank', 2, 'terracotta'),
    (-522, 393, 'limestone_bank', 2, 'buff_brick'),
    (-43, 253, 'limestone_bank', 3),
    (-1978, -985, 'midrise_condo', 7, 'dark_brick'),
    (-11, -445, 'glass_office', 5),
    (-1288, -399, 'small_office', 5),
    (-1303, -214, 'modern_retail', 5),
    (-161, -632, 'hospital', 7),
    (-82, -607, 'hospital', 7),
    (-160, -1103, 'hospital', 7),
    (-1341, -405, 'small_office', 5, 'red_brick'),
    (-953, -403, 'small_office', 5, 'buff_brick'),
    (-2327, -528, 'small_office', 5),
    (-1822, -467, 'institutional_modern', 5, 'concrete'),
    (131, -1989, 'glass_condo', 7, 'dark_metal'),
    (148, -524, 'glass_condo', 7, 'dark_metal'),
    (202, -665, 'glass_condo', 7),
    (-650, 400, 'glass_condo', 7, 'metal_panel'),
    (522, 1032, 'glass_condo', 7),
    (564, 1072, 'glass_condo', 7),
    (-487, 702, 'glass_office', 7),
    (-180, 235, 'glass_office', 7),
    (-47, 110, 'precast_office', 5, 'precast'),
    (-1326, -206, 'modern_retail', 5),
    (-1327, -224, 'modern_retail', 5),
    (-2983, 1094, 'modern_retail', 6, 'glass'),
    (-3020, 770, 'glass_condo', 7),
    (-1033, -1163, 'utility', 4, 'concrete'),
    (326, -765, 'slab_apartment', 4),
    (230, 16, 'precast_office', 6, 'limestone'),
    (447, 470, 'glass_condo', 7),
    (612, -1122, 'glass_condo', 6),
    (-687, -2788, 'glass_condo', 7),
    (834, -1963, 'slab_apartment', 5),
    (-490, -2096, 'hotel', 3, 'buff_brick'),
    (-1919, -1950, 'podium_condo', 7, 'dark_brick'),
    # towers of the skyline
    (143, -190, 'glass_office', 6, 'glass'),
    (93, 14, 'precast_office', 5, 'metal_panel'),
    (101, -366, 'precast_office', 5, 'metal_panel'),
    (231, 1100, 'glass_condo', 7, 'glass'),
    (16, 310, 'hotel', 7, 'glass'),
    (62, 826, 'glass_office', 7, 'glass'),
    (62, 967, 'glass_office', 7, 'glass'),
    (-132, 1176, 'glass_condo', 7, 'glass'),
    (-25, -2263, 'hotel', 7, 'glass'),
    (-488, -453, 'glass_condo', 7, 'glass'),
    (217, -54, 'glass_condo', 7, 'glass'),
    (215, 785, 'glass_condo', 7, 'glass'),
    (503, 25, 'glass_condo', 7),
    (103, 247, 'glass_office', 7, 'glass'),
    (53, 173, 'glass_office', 7, 'glass'),
    (134, -2183, 'glass_condo', 7, 'glass'),
    (-1322, 708, 'glass_office', 7, 'glass'),
    (938, -1889, 'podium_condo', 7, 'red_brick'),
    (723, -309, 'glass_condo', 7),
    (448, 173, 'glass_condo', 7),
    (1758, 765, 'glass_condo', 7),
    (-1202, 493, 'glass_condo', 6),
    (-1093, 465, 'glass_condo', 7),
    (141, 971, 'podium_condo', 6),
    (-11, -1510, 'podium_condo', 5, 'precast'),
    (344, 742, 'podium_condo', 5, 'red_brick'),
    (280, -922, 'glass_condo', 7),
    (-98, -836, 'podium_condo', 5, 'glass'),
    (-420, -2154, 'glass_condo', 7),
    (-198, -2063, 'podium_condo', 7, 'limestone'),
    (-164, -1880, 'podium_condo', 7, 'limestone'),
    (-189, 79, 'hotel', 4, 'concrete'),
    (544, 1163, 'glass_office', 7, 'glass'),
    (97, 1362, 'hotel', 5, 'concrete'),
    (55, 1319, 'hotel', 5, 'concrete'),
    (-80, 1400, 'slab_apartment', 4, 'concrete'),
    (-167, 1434, 'slab_apartment', 4, 'concrete'),
    (-1921, -1962, 'podium_condo', 7, 'dark_brick'),
    (-1970, -2004, 'podium_condo', 7, 'dark_brick'),
    (-1960, -1942, 'podium_condo', 7, 'red_brick'),
    (-1918, -1920, 'podium_condo', 7, 'red_brick'),
    (-1540, 170, 'podium_condo', 7, 'buff_brick'),
    # old and well known
    (529, 376, 'church', 1, 'buff_brick'),
    (432, -173, 'church', 0, 'buff_brick'),
    (110, 100, 'limestone_bank', 2, 'limestone'),
    (658, 456, 'institutional_stone', 0, 'limestone'),
    (89, 765, 'institutional_stone', 3, 'limestone'),
    (2543, -830, 'institutional_stone', 0, 'buff_brick'),
    (-51, 953, 'limestone_bank', 3, 'limestone'),
    (-3098, 1022, 'institutional_stone', 2, 'buff_brick'),
    (875, 1206, 'glass_office', 7, 'glass'),
    (-3540, 1200, 'institutional_modern', 6, 'metal_panel'),
    (2667, 664, 'industrial', 3, 'red_brick'),
    (2752, 614, 'glass_office', 6, 'glass'),
    (2640, 10, 'warehouse', 1, 'red_brick'),
]

AREAS = []
for line in MIX.strip().split('\n'):
    name, boxes, *forms = [q.strip() for q in line.split(' ; ')]
    AREAS.append(
        (
            name,
            [tuple(map(int, b.split(','))) for b in boxes.split()],
            {
                f.split()[0]: {'F' + e.split(':')[0]: float((e.split(':') + ['1'])[1]) for e in f.split()[1:]}
                for f in forms
            },
        )
    )
SEGMENTS = {
    m[1]: (m[2], [tuple(map(int, r.split('..'))) for r in m[3].split()])
    for q in re.split(r'[|\n]', SHOPPING)
    if (m := re.match(r'\s*(.*?) ([xz]) (.*\S)', q))
}


def area(x, z):
    """Index of the part of town: the first box that contains the point, else the nearest."""
    return min(
        range(len(AREAS)),
        key=lambda i: (min(max(a - x, 0, x - c) + max(b - z, 0, z - d) for a, b, c, d in AREAS[i][1]), i),
    )


def shopping(street, x, z):
    """Is this a stretch of a main street with shops on both sides?"""
    a = SEGMENTS.get(street)
    return bool(a) and any(p - 12 <= (x if a[0] == 'x' else z) <= q + 12 for p, q in a[1])
