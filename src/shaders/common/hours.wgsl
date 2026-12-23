// Share of rooms, shops and signs that are lit right now, by use (table and sources: src/render/hours.ts,
// docs/research/facades.md 9.1).
// Give every window, shop or sign a fixed random number and light it while that number is below its share: they then
// go on and off one by one.
#use frame
const USE_CONDO = 0u;
const USE_CONDO_DIM = 1u;
const USE_SLAB = 2u;
const USE_SLAB_DIM = 3u;
const USE_HOUSE = 4u;
const USE_FLAT = 5u;
const USE_OFFICE_OLD = 6u;
const USE_OFFICE_NEW = 7u;
const USE_LOFT = 8u;
const USE_SHOP = 9u;
const USE_DISPLAY = 10u;
const USE_BAR = 11u;
const USE_SIGN = 12u;
const USE_HOSPITAL = 13u;
const USE_CAMPUS = 14u;
const USE_HOTEL = 15u;
fn litShare(use_: u32) -> f32 { return frame.lit[use_ >> 2u][use_ & 3u]; }
// one room, r = its random number, soft edge over a hundredth so nothing blinks while the clock runs
fn litOne(use_: u32, r: f32) -> f32 { return smoothstep(-.005, .005, litShare(use_) - r); }
