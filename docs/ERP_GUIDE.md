# Keiyian ERP - departments, roles and setup

## Departments

| Department | What it records |
|---|---|
| HR | Staff (with KRA PIN, NSSF and SHA numbers), contracts, salary reviews and promotions, payroll, disciplinary cases (letters served, dismissals, summary), terminations, and the members register (pioneer founders and their hereditary successors). Payroll: staff get no allowances, so gross pay is the basic salary. Each month's line takes PAYE, NSSF, SHIF and the housing levy, worked out from the gross pay at the rates in force (NSSF 6% in two tiers, up to KES 9,000 and then up to KES 108,000 from February 2026; SHIF 2.75%, at least KES 300; housing levy 1.5%; PAYE on the gross less those three, at 10%, 25%, 30%, 32.5% and 35%, less personal relief of KES 2,400), plus any other deductions HR names (an advance, a loan, welfare); net pay is the gross less them all. Statutory deductions can be left off for a casual worker or intern, on the staff record or a single line. Lines keep the figures they were worked out with, so past e-slips and P9 forms do not change. Reports: staff (the active staff and by department), payroll (each line, the statutory deductions to remit with the employer's share, by department, other deductions), contracts, salary reviews, disciplinary, terminations and members, each on its own or together; and, under Pay documents, e-slips (a month's pay: earnings, each deduction and the net pay) and P9 forms (the KRA tax deduction card for a year, A to O), for every staff member or one. The employer's KRA PIN on the P9 comes from EMPLOYER_KRA_PIN in the server's .env. |
| Livestock | Herd register by dairy (Dairy A, Dairy C; a male is not kept in a dairy). Each animal has a type: calf, heifer, lactating cow, dry cow, steer or breeding bull (a female is a calf, heifer, lactating or dry cow; a male a calf, steer or breeding bull). It also records the dam, the sire, the DOB, how the animal was bred (natural mating with a breeding bull on the farm or an outside bull, or AI with the AI bull's name or code) and the dates each animal joined and left the herd. Calvings (twins included) and lactations: recording a calving makes the dam a lactating cow and the calf a calf; drying her off makes her a dry cow. Vaccinations record the vaccination type (FMD, LSD, Blanthax, or Other by name), the dosage rate and the next vaccination date, which is filled in from how often the type is given (FMD every 6 months, LSD and Blanthax every 12). Those due within 30 days or overdue are listed above the vaccinations until a later vaccination of the same type covers the animals. Health records are laid out as in the health book: date, cow name / tag, DX (diagnosis), treatment, remarks. A vaccination or health record is for animals chosen by tag (several on one line) or for a group: the whole herd, the cows in milk, all the herd except the cows in milk, calves, heifers, dry cows, steers or breeding bulls. The group's animals that day are recorded with it, so a tag finds every record an animal was in. Milk per cow in litres (Dairy A milks morning and evening, Dairy C also at midday; calves and heifers are not on the milking sheet), and milk sent to MVA in litres, never more than was recorded at that milking and not yet sent. Feeds: the feed formulations (each ingredient of a batch in kg and its share of the mix, who it is for and the feeding rate; once feed has been given from a formulation its ingredients stay as they were, so a new mix is a new formulation) and the feed given each day to a group of the herd, in a dairy or not: a formulation, napier grass, hay, silage, maize stover, dairy meal, calf pellets, mineral salt / premix or another feed by name, in kg, bales or litres, with the animals fed counted from the group unless entered. The dashboard shows the herd today by type, the animals under treatment and the feed given today. Reports: the herd by type, milk, calvings (with breeding and sire), vaccinations, health and feeds (feed given by feed and per animal fed, each feeding, the ingredients the formulations used and each formulation given), each on its own or together as the full report. |
| Milk Value Addition (MVA) | All milk is in litres. Milk received from the Keiyian Livestock Section and from numbered local farmers (130, 131, ...; the farmer number identifies a farmer across the cooperative and is what farmers are searched by), with remarks on any milk rejected at collection (a farmer whose milk was all rejected is recorded with no litres and is not paid for it), the milk price per litre, where each day's milk went (Mala, Yoghurt, NKCC, Own use, Local sale, Staff, Police, School, Spoilage), and the product output: Mala, Yoghurt in 1 litre, 500 ml, 250 ml and 150 ml, Mala and Yoghurt in bulk (litres), and Fresh Pasteurised Milk in 250 ml packets. Stock is in two: Raw materials (raw milk and the yoghurt cups, 150 ml, 250 ml, 500 ml and 1 litre, recorded when received) and Products. Each piece of yoghurt packed uses a cup of its size, so yoghurt output needs the cups in stock; deleting an output puts them back. Products, bulk ones included, are sent to Sales; raw milk goes to Sales through the local sale allocation. |
| Sales | Products received from MVA, local sales (cash, M-Pesa or credit), vehicles and their two-person crew, morning dispatch and evening returns, damages and customer replacements, and Sales stock. |
| Stores | Items by name and category (transport & construction, crops, animal feeds, MVA processing tools, other), the stock in the store with each item's stock card, requests from the departments, deliveries to expect, goods received and stock out to departments, in quantities only (no item codes, costs or prices). Goods received add to stock and stock out takes from it. Each purchase order Accounts raises appears under Stores -> Deliveries (with a count in the sidebar and in the bell); Stores records what arrives, in full or in parts, store items come into stock as goods received, and Accounts is told. Reports: stock out, goods received and stock remaining. |
| Crops | Sugarcane, tea, coffee and fodder farms: farm number, Field ID (each farm's unique identification number, which farms are searched by), acreage, location, ratoon count, status history and harvests. Reports: a summary (farms and acres by crop), then one report per crop listing each farm's number, Field ID, location, age, acres, ratoon (sugarcane) and status as at the end of the period. Age counts from planting, or for sugarcane and fodder from the last harvest after it; tea and coffee are aged from planting. |
| Accounts | Income and expenses under the cooperative's categories, each recorded against a department: HR, Livestock, Milk Value Addition, Sales, Stores, Tea, Sugarcane, Coffee (Crops counts as its three crops, though requisitions still come from Crops), Accounts, Dispensary and Rentals. Cash/bank/M-Pesa accounts, farmer milk payments, member dividends, salaries, suppliers and purchase orders (Accounts also does procurement). Paying a salary records an expense under Salaries, charged to the staff member's department; paying a member records one under Members payment. Accounts raises no requisitions and asks Stores for nothing: it approves, returns or rejects. When Stores records a delivery against a purchase order, Accounts is told (a count beside Purchase orders and in the bell). Reports: requisitions raised, approved and declined; income and expenses for all departments, and for each department on its own. |

Income categories: Coop Agency Commission, Rentals, Coop Holding, Sales revenue (banked), Other income.
Expense categories: Members payment, Salaries, Hired transport services, Travel and subsistence, Acting allowances, Postage and telephone, Printing and stationery, Electricity, Oil and fuel, Consultancy, Auditing fee, Security, Legal fee, Food and beverage, Sundry expense, Purchases (supplier payments), Other expenses.
These lists live in `server/src/config/catalog.js`.

## Roles

| Role | Can do |
|---|---|
| Super Admin | Everything, including creating other administrators. |
| System Admin | Creates and manages user accounts; full access to records. Does not approve requisitions. |
| General Manager | Reads every department and report; approves requisitions. Does not enter data. |
| Head of Department | Everything in their department, plus deleting records and head-only steps (approve payroll, void entries, adjust stock after a count). The head of Accounts approves requisitions. |
| Officer | Records and edits their department's data. |

Staff see their own department only; the General Manager and administrators see every department. Hand-overs are done by the receiving department: MVA receives milk from Livestock, Sales receives products from MVA, Accounts pays payroll approved by HR.

All rules are in `server/src/config/access.js`; the browser receives the computed permissions at sign-in.

## Requisitions

1. A department raises a requisition: items with estimated cost, each with its own purpose or justification. Stores and Accounts do not.
2. The head of Accounts or the General Manager approves, returns (with a comment) or rejects it. Nobody can decide their own requisition.
3. A returned requisition can be edited and resubmitted by the person who raised it.
   A requisition can carry the supplier's proforma invoice: attach it as a PDF (up to 5 MB) when raising it, then send. Accounts opens or downloads it from the requisition, and sees it while approving. Changing a returned requisition, the proforma can be replaced or removed.
4. Accounts buys or pays for what was approved and marks it fulfilled.
5. Everyone in the department hears of each answer given by someone else: a count beside Requisitions -> To Accounts in the sidebar, and an item in the bell, until they open that list, where the answers since they last looked are listed and marked New. Answers to requests to Stores are counted the same way beside To Stores.

### Requests to Stores

1. A department asks Stores for items under Requisitions -> To Stores (items from the store's list, with quantities and what each is for). What an item is for goes on its stock out.
2. Stores sees the request under Stores -> Requests (and on its dashboard and bell) and dispatches it: the date, who received the items, and how much of each line (never more than asked for, nor more than the store holds). Each line becomes a stock out to that department and comes off stock.
3. Stores may decline a request with a reason; the person who asked may cancel it while it is waiting.
4. A department may still ask by word of mouth: Stores then records the stock out directly.

## End-of-day reports

Reports -> choose the report in the sidebar (departments with several, such as Crops and Accounts, list each one, Accounts' in two groups: Requisitions and Income & expenses) and the period -> view on screen, Print, Download PDF or Download CSV. Every report is laid out on A4 landscape pages, the same on screen, printed and in the PDF: the cooperative header on the first page, the Summary across the page, each table with its columns sized to what is in them (dates, amounts and reference numbers never wrap; the rest of the width is shared evenly), a long table carried on to the next page under its headings, the sign-off lines at the foot of the last page, and on every page the system-generated note with the page number. On a phone a page is shown whole; pinch to zoom, or download the PDF. Staff see their own department; the General Manager, administrators and Accounts can see every department or "All departments" in one file.

## Accounts and passwords

* A System Admin creates each login under User accounts: name, email, role, department (for heads and officers), and optionally the HR staff record.
* The system generates a temporary password, shown once (and emailed if SMTP is configured). The user must choose their own password at first sign-in.
* Passwords need at least 10 characters with letters and numbers. Eight failed sign-ins lock that email for 15 minutes.
* Recording a termination in HR deactivates the linked login automatically.

## Setting up a database

```powershell
docker compose up -d postgres
cd server
npm ci
npm run prisma:deploy      # creates the tables
npm run seed:admin         # first super admin from SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD
npm run dev
```

The server creates the milk products, MVA's yoghurt cups and a "Cash on Hand" account on start-up if they are missing. Set opening balances on the Accounts tab before paying expenses: an account cannot be paid below zero.

With Docker Compose, run `npm run prisma:deploy` against the database before starting the `api` service for the first time.

## Tests

```powershell
cd server
npm test                                             # unit tests
$env:TEST_DATABASE_URL="postgresql://.../empty_db"   # an EMPTY, migrated database
npm run test:integration                             # every department end to end
```
