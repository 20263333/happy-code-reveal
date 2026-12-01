import { test } from "node:test";
import assert from "node:assert/strict";
import { CreateBlockSchema, buildBlockApartmentRows } from "./blocks.functions";

test("CreateBlockSchema parses apartment_rooms successfully", () => {
  const parsed = CreateBlockSchema.parse({
    parent_id: "00000000-0000-0000-0000-000000000001",
    name: "Блоки А",
    floor_count: 16,
    apartments_per_floor: 3,
    apartment_areas: [50, 75, 100],
    apartment_rooms: [1, 2, 3],
  });

  assert.equal(parsed.floor_count, 16);
  assert.equal(parsed.apartments_per_floor, 3);
  assert.deepEqual(parsed.apartment_areas, [50, 75, 100]);
  assert.deepEqual(parsed.apartment_rooms, [1, 2, 3]);
});

test("CreateBlockSchema accepts null or omitted apartment_rooms", () => {
  const parsed = CreateBlockSchema.parse({
    parent_id: "00000000-0000-0000-0000-000000000001",
    name: "Блоки Б",
    floor_count: 5,
    apartments_per_floor: 2,
    apartment_areas: [40, 60],
    apartment_rooms: [1, null],
  });

  assert.deepEqual(parsed.apartment_rooms, [1, null]);
});

test("buildBlockApartmentRows propagates rooms upwards to all residential floors", () => {
  // 16 floors: Floor 1 is commercial (shops), floors 2-16 are residential (13 apartments per floor)
  const floors = Array.from({ length: 16 }, (_, i) => ({
    id: `floor-${i + 1}`,
    floor_number: i + 1,
  }));

  const apartmentRooms = [1, 1, 2, 2, 3, 1, 2, 1, 3, 2, 1, 2, 4];
  const apartmentAreas = [45, 48, 65, 70, 95, 42, 60, 47, 88, 64, 49, 63, 110];

  const rows = buildBlockApartmentRows({
    projectId: "proj-1",
    floors,
    startFloor: 1,
    commercialFloors: 1, // floor 1 has shops
    shopsPerFloor: 2,
    apartmentsPerFloor: 13,
    apartmentAreas,
    apartmentRooms,
    shopArea: 120,
  });

  // Total apartments = 2 shops (floor 1) + 15 residential floors * 13 = 2 + 195 = 197
  assert.equal(rows.length, 197);

  // Check shop rows on Floor 1
  const shops = rows.filter((r) => r.floor_id === "floor-1");
  assert.equal(shops.length, 2);
  assert.equal(shops[0].apartment_number, "М-1");
  assert.equal(shops[0].area, 120);
  assert.equal(shops[0].rooms, null);
  assert.equal(shops[1].apartment_number, "М-2");

  // Check residential floors: Floor 2 (first residential floor)
  const floor2Apts = rows.filter((r) => r.floor_id === "floor-2");
  assert.equal(floor2Apts.length, 13);
  for (let i = 0; i < 13; i++) {
    assert.equal(floor2Apts[i].rooms, apartmentRooms[i], `Floor 2 apt ${i + 1} rooms mismatch`);
    assert.equal(floor2Apts[i].area, apartmentAreas[i], `Floor 2 apt ${i + 1} area mismatch`);
  }

  // Check Floor 3
  const floor3Apts = rows.filter((r) => r.floor_id === "floor-3");
  assert.equal(floor3Apts.length, 13);
  for (let i = 0; i < 13; i++) {
    assert.equal(floor3Apts[i].rooms, apartmentRooms[i], `Floor 3 apt ${i + 1} rooms mismatch`);
    assert.equal(floor3Apts[i].area, apartmentAreas[i], `Floor 3 apt ${i + 1} area mismatch`);
  }

  // Check Top Floor (Floor 16)
  const floor16Apts = rows.filter((r) => r.floor_id === "floor-16");
  assert.equal(floor16Apts.length, 13);
  for (let i = 0; i < 13; i++) {
    assert.equal(floor16Apts[i].rooms, apartmentRooms[i], `Floor 16 apt ${i + 1} rooms mismatch`);
    assert.equal(floor16Apts[i].area, apartmentAreas[i], `Floor 16 apt ${i + 1} area mismatch`);
  }
});
