import { fullName, money } from "./format";

// Drop-down sources shared by many forms.

export const refs = {
  employees: { path: "/hr/employees", params: { status: "active" }, label: (e) => `${e.staffNumber} - ${fullName(e)}` },
  allEmployees: { path: "/hr/employees", label: (e) => `${e.staffNumber} - ${fullName(e)} (${e.status})` },
  members: { path: "/hr/members", params: { status: "active" }, label: (m) => `${m.memberNumber} - ${fullName(m)}` },
  allMembers: { path: "/hr/members", label: (m) => `${m.memberNumber} - ${fullName(m)}` },

  animals: { path: "/livestock/animals", params: { status: "active" }, label: (a) => `${a.tagNumber}${a.name ? ` - ${a.name}` : ""}`, hint: (a, label) => label("animalTypes", a.animalType) },
  // A dam: an active female past calfhood (a heifer too, calving for the first time).
  cows: { path: "/livestock/animals", params: { status: "active", sex: "female" }, label: (a) => `${a.tagNumber}${a.name ? ` - ${a.name}` : ""}`, filter: (a) => a.animalType !== "calf" },
  // A sire on the farm: a breeding bull, sold or dead ones too for the older calves.
  bulls: { path: "/livestock/animals", params: { sex: "male", animalType: "breeding_bull" }, label: (a) => `${a.tagNumber}${a.name ? ` - ${a.name}` : ""}` },
  // The feed formulations in use, for feed given from one.
  feedFormulations: { path: "/livestock/feed-formulations", params: { isActive: "true" }, label: (f) => f.name, hint: (f, label) => label("herdGroups", f.herdGroup) },

  milkSuppliers: { path: "/mva/milk-suppliers", params: { status: "active" }, label: (s) => `${s.supplierNumber} - ${fullName(s)}` },
  products: { path: "/sales/products", params: { isActive: "true" }, label: (p) => `${p.name} (${p.unit})` },
  processedProducts: { path: "/sales/products", params: { isActive: "true" }, label: (p) => `${p.name} (${p.unit})`, filter: (p) => p.code !== "RAW_MILK" },

  // Includes products no longer sold, so leftover stock can still be adjusted.
  allProducts: { path: "/sales/products", label: (p) => `${p.name} (${p.unit})${p.isActive ? "" : " - no longer sold"}` },
  openTrips: { path: "/sales/dispatches", params: { status: "dispatched" }, label: (d) => `${d.vehicle?.registrationNumber} - ${d.dispatchNumber}` },
  vehicles: { path: "/sales/vehicles", params: { status: "active" }, label: (v) => `${v.registrationNumber} - ${v.driverName} / ${v.salesPersonName}` },

  // Items are known by name; their unit is shown beside the quantity, not in the list.
  storeItems: { path: "/stores/items", params: { isActive: "true" }, label: (i) => i.name },
  // What a department can ask Stores for (names only; quantities stay with Stores).
  requestableStoreItems: { path: "/store-requests/items", label: (i) => i.name },
  // Farms are known by their Field ID (farms registered before it was required may have none yet).
  farms: { path: "/crops/farms", label: (f) => [f.farmNumber, f.fieldId && `Field ID ${f.fieldId}`, f.location].filter(Boolean).join(" · ") },

  moneyAccounts: { path: "/accounts/accounts/balances", label: (a) => `${a.name} (${money(a.balance)})`, filter: (a) => a.isActive },
  suppliers: { path: "/accounts/suppliers", params: { status: "active" }, label: (s) => s.name },
  approvedRequisitions: { path: "/requisitions", params: { status: "approved" }, label: (r) => `${r.requisitionNumber} - ${r.title}` },
};
