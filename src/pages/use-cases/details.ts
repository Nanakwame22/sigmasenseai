/**
 * The longer write-up behind each example scenario: what the problem costs,
 * why nobody acted yet, the causes the team found, the plan they ran and the
 * result. Kept apart from scenarios.ts so the cards stay light.
 *
 * Every figure here is an illustration for an imagined organisation, not a
 * customer result. The page says so next to the numbers.
 */

export interface ScenarioDetail {
  /** The setting and scale, after the one-paragraph problem. */
  context: string;
  /** Why the usual reports and alerts didn't catch it. */
  whyMissed: string;
  /** Who feels the problem. */
  affects: string[];
  /** What the problem costs if nothing changes. */
  impact: { icon: string; value: string; label: string }[];
  /** Causes found in step 2, as a share of cases (%), largest first. */
  causes: { name: string; share: number }[];
  /** The changes made in step 3. */
  actions: { task: string; owner: string; week: string }[];
  /** Where the metric settled once the fix was in place. */
  result: { value: number; weeks: number; wins: string[] };
}

export const DETAILS: Record<string, ScenarioDetail> = {
  readmissions: {
    context:
      'The cardiology service discharges about 140 heart-failure patients a month. One in five comes back within 30 days, often through the emergency department, and each return is a longer, costlier stay than the first.',
    whyMissed:
      'The monthly quality report compares the rate with the 20% penalty line. At 19.4% it still shows green, so the slow climb looks like normal variation until the month it tips over.',
    affects: ['Patients and families', 'Cardiology ward nurses', 'Emergency department', 'Finance and quality'],
    impact: [
      { icon: 'ri-money-dollar-circle-line', value: '$1.4M', label: 'a year in penalties at risk if the rate passes 20%' },
      { icon: 'ri-hotel-bed-line', value: '27', label: 'extra readmissions a month at the current rate' },
      { icon: 'ri-time-line', value: '5.6 days', label: 'average length of each return stay' },
    ],
    causes: [
      { name: 'Medicines not reviewed with the patient at discharge', share: 41 },
      { name: 'No follow-up call within 48 hours', share: 29 },
      { name: 'Clinic appointment more than 14 days away', share: 17 },
      { name: 'Other', share: 13 },
    ],
    actions: [
      { task: 'Pharmacist reviews medicines with every patient before discharge', owner: 'Pharmacy lead', week: 'Week 2' },
      { task: 'Nurse calls each patient within 48 hours of going home', owner: 'Ward manager', week: 'Week 3' },
      { task: 'Book a clinic slot within 7 days before the patient leaves', owner: 'Clinic coordinator', week: 'Week 4' },
      { task: 'Add the discharge checklist to the SOP library', owner: 'Quality lead', week: 'Week 5' },
    ],
    result: {
      value: 15.6,
      weeks: 10,
      wins: ['Back under the 20% penalty line with room to spare', 'Every discharge now gets a medicines review', 'Gain held through six months of watching'],
    },
  },
  'emergency-department': {
    context:
      'The department sees about 260 patients a day, with a peak between 6 and 10 pm. Evening staff change over at 7 pm, right in the middle of the rush.',
    whyMissed:
      'The daily average mixes quiet mornings with busy evenings, so the full-day figure looks fine. Only the evening waits are drifting, and nobody looks at them on their own.',
    affects: ['Patients waiting to be seen', 'Triage nurses', 'Emergency doctors', 'Hospital managers'],
    impact: [
      { icon: 'ri-walk-line', value: '6%', label: 'of evening patients leave without being seen on bad nights' },
      { icon: 'ri-emotion-unhappy-line', value: '3×', label: 'more complaints on nights the wait passes 40 minutes' },
      { icon: 'ri-alarm-warning-line', value: '45 min', label: 'limit the department is heading for within two weeks' },
    ],
    causes: [
      { name: 'Too few triage staff at the 7 pm shift change', share: 46 },
      { name: 'Beds not freed quickly on the wards', share: 24 },
      { name: 'Slow handover between shifts', share: 18 },
      { name: 'Other', share: 12 },
    ],
    actions: [
      { task: 'Stagger the evening shift so half the team starts at 5 pm', owner: 'Nursing manager', week: 'Week 1' },
      { task: 'Add a rapid-triage nurse from 6 to 10 pm', owner: 'ED lead', week: 'Week 1' },
      { task: 'Write the new triage steps up as a standard procedure', owner: 'Charge nurse', week: 'Week 2' },
      { task: 'Compare waits before and after with a hypothesis test', owner: 'Quality analyst', week: 'Week 4' },
    ],
    result: {
      value: 27,
      weeks: 5,
      wins: ['Evening waits back under the 30-minute target', 'Fewer people leaving without being seen', 'Fixed with a one-week Kaizen, not a long project'],
    },
  },
  'packaging-defects': {
    context:
      'The line fills and seals about 48,000 units a shift. Defective packs are pulled at the end of the line, but some reach customers as leaking or split packs.',
    whyMissed:
      'The line’s alarm only fires at 2.5%. A jump to 2.1% stays below it, so without a control chart the change would look like a slightly worse day.',
    affects: ['Line operators', 'Quality team', 'Customers', 'Purchasing'],
    impact: [
      { icon: 'ri-delete-bin-line', value: '430', label: 'extra scrapped units every shift' },
      { icon: 'ri-money-dollar-circle-line', value: '$18K', label: 'a week in scrap and rework' },
      { icon: 'ri-customer-service-line', value: '2.4×', label: 'more customer complaints about leaking packs' },
    ],
    causes: [
      { name: 'New supplier’s film seals poorly at current settings', share: 58 },
      { name: 'Sealing temperature drifting on one head', share: 21 },
      { name: 'Operator changeover steps skipped', share: 11 },
      { name: 'Other', share: 10 },
    ],
    actions: [
      { task: 'Check each incoming film batch against the spec', owner: 'Goods-in inspector', week: 'Week 1' },
      { task: 'Adjust sealing temperature and dwell time for the new film', owner: 'Process engineer', week: 'Week 2' },
      { task: 'Add the sealing check to the changeover SOP', owner: 'Shift supervisor', week: 'Week 2' },
      { task: 'Agree a film specification with the supplier', owner: 'Purchasing', week: 'Week 4' },
    ],
    result: {
      value: 1.0,
      weeks: 4,
      wins: ['Defects back to normal within a month', 'Supplier now meets an agreed film spec', 'Control chart catches the next jump on day one'],
    },
  },
  'on-time-delivery': {
    context:
      'The distributor relies on 40 suppliers across three regional sites. Late inbound stock turns straight into late orders for its own customers.',
    whyMissed:
      'The overall figure hides that two suppliers cause most of the lateness. And one supplier’s data feed had stopped, so part of the picture was a week out of date.',
    affects: ['Customers waiting on orders', 'Buyers', 'Warehouse planners', 'Supplier managers'],
    impact: [
      { icon: 'ri-truck-line', value: '1 in 13', label: 'orders now arrive late' },
      { icon: 'ri-money-dollar-circle-line', value: '$62K', label: 'a month in expedited freight' },
      { icon: 'ri-file-warning-line', value: '2', label: 'key customer contracts with late-delivery penalties' },
    ],
    causes: [
      { name: 'Two suppliers missing agreed lead times', share: 52 },
      { name: 'Lead times in the system out of date', share: 23 },
      { name: 'Stale data from a stopped supplier feed', share: 14 },
      { name: 'Other', share: 11 },
    ],
    actions: [
      { task: 'Agree realistic lead times with the two suppliers', owner: 'Supplier manager', week: 'Week 2' },
      { task: 'Start a weekly review call with each of them', owner: 'Buyer', week: 'Week 2' },
      { task: 'Reconnect the stopped data feed and add a freshness check', owner: 'Data team', week: 'Week 1' },
      { task: 'Move some volume to a backup supplier', owner: 'Procurement lead', week: 'Week 5' },
    ],
    result: {
      value: 95.3,
      weeks: 9,
      wins: ['On-time delivery back above the 95% target', 'The Data steward agent now flags stale feeds', 'Expedited freight spend cut by more than half'],
    },
  },
  infections: {
    context:
      'The 24-bed intensive care unit has about 4,500 central-line days a year. Each infection means a sicker patient, a longer stay and a report to the regulator.',
    whyMissed:
      'Infections are rare, so the rate jumps around from week to week. Three high weeks in a row look like bad luck unless someone tests whether the level has truly shifted.',
    affects: ['Critically ill patients', 'ICU nurses', 'Infection prevention team', 'Hospital board'],
    impact: [
      { icon: 'ri-virus-line', value: '3', label: 'extra infections a quarter at the current level' },
      { icon: 'ri-money-dollar-circle-line', value: '$46K', label: 'extra cost of care for each infection' },
      { icon: 'ri-government-line', value: 'Public', label: 'rates are reported to the regulator' },
    ],
    causes: [
      { name: 'Line-care checklist skipped on night shifts', share: 54 },
      { name: 'Dressing changes overdue', share: 22 },
      { name: 'New staff not yet trained on the bundle', share: 15 },
      { name: 'Other', share: 9 },
    ],
    actions: [
      { task: 'Bring in a standard line-care bundle on every shift', owner: 'ICU nurse educator', week: 'Week 2' },
      { task: 'Name a night-shift line-care champion', owner: 'ICU manager', week: 'Week 2' },
      { task: 'Train new starters on the bundle in their first week', owner: 'Nurse educator', week: 'Week 3' },
      { task: 'Audit checklist completion weekly', owner: 'Infection prevention', week: 'Week 4' },
    ],
    result: {
      value: 0.8,
      weeks: 12,
      wins: ['Rate back to its usual level within a quarter', 'Checklist completion above 95% on every shift', 'Weekly audit runs from the same data'],
    },
  },
  'lab-results': {
    context:
      'The laboratory phones or messages about 90 critical results a day. Each one, such as a dangerously low potassium level, needs a clinician to act quickly.',
    whyMissed:
      'Most results are still acknowledged in time, so the weekly figure only dips a little. The misses hide at handover and weekends, which the average smooths away.',
    affects: ['Patients with critical results', 'Doctors on call', 'Laboratory staff', 'Patient safety team'],
    impact: [
      { icon: 'ri-alarm-warning-line', value: '35', label: 'critical results a week acknowledged late' },
      { icon: 'ri-shield-cross-line', value: 'Safety', label: 'risk: delayed treatment for the sickest patients' },
      { icon: 'ri-file-list-3-line', value: 'Audit', label: 'finding if the rate drops below 95%' },
    ],
    causes: [
      { name: 'Results sent to a shared inbox nobody owns at handover', share: 49 },
      { name: 'Weekend cover not set up in the system', share: 27 },
      { name: 'Wrong contact number on file', share: 13 },
      { name: 'Other', share: 11 },
    ],
    actions: [
      { task: 'Route each critical result to a named clinician', owner: 'Lab manager', week: 'Week 1' },
      { task: 'Alert a backup clinician after 15 minutes with no response', owner: 'IT systems lead', week: 'Week 2' },
      { task: 'Set up weekend cover rotas in the system', owner: 'Medical rota team', week: 'Week 2' },
      { task: 'Write the handover steps up as a standard procedure', owner: 'Patient safety lead', week: 'Week 3' },
    ],
    result: {
      value: 98.7,
      weeks: 4,
      wins: ['Above the 98% target again', 'Every critical result has a named owner', 'Weekend misses almost gone'],
    },
  },
  'surgery-starts': {
    context:
      'The hospital runs 12 operating theatres. A first case that starts 20 minutes late pushes back every operation after it, and the last one is often cancelled.',
    whyMissed:
      'Each late start has its own excuse, such as a late porter or a missing form. Looking case by case, nobody sees that the overall rate has fallen for six weeks.',
    affects: ['Patients waiting for surgery', 'Surgeons and anaesthetists', 'Theatre nurses', 'Waiting list managers'],
    impact: [
      { icon: 'ri-calendar-close-line', value: '9', label: 'operations cancelled a week because lists overrun' },
      { icon: 'ri-money-dollar-circle-line', value: '$2,300', label: 'cost of each hour of idle theatre time' },
      { icon: 'ri-hourglass-line', value: '+3 weeks', label: 'added to the waiting list this quarter' },
    ],
    causes: [
      { name: 'Patient arrives late from the ward', share: 38 },
      { name: 'Consent form missing or unsigned', share: 27 },
      { name: 'Surgeon or anaesthetist not ready', share: 19 },
      { name: 'Equipment not set up', share: 9 },
      { name: 'Other', share: 7 },
    ],
    actions: [
      { task: 'Phone each patient the evening before surgery', owner: 'Pre-op nurse', week: 'Week 1' },
      { task: 'Check consent is signed the day before', owner: 'Ward clerk', week: 'Week 1' },
      { task: 'Send the porter for the first patient at 7:30', owner: 'Theatre coordinator', week: 'Week 2' },
      { task: 'Publish the pre-op checklist in the SOP Builder', owner: 'Theatre manager', week: 'Week 2' },
    ],
    result: {
      value: 86,
      weeks: 6,
      wins: ['On-time first starts above the 85% target', 'Fewer cancellations at the end of the day', 'Same checklist used on every ward'],
    },
  },
  'patient-falls': {
    context:
      'The hospital has 420 inpatient beds, and about a third of patients are over 75. A fall can mean a broken hip, a longer stay and a formal investigation.',
    whyMissed:
      'Falls are reported one at a time as incidents. Each is investigated, but the monthly rate is only reviewed at a committee that meets every quarter.',
    affects: ['Older patients', 'Night nurses', 'Families', 'Patient safety team'],
    impact: [
      { icon: 'ri-first-aid-kit-line', value: '11', label: 'falls a month at the current rate' },
      { icon: 'ri-hotel-bed-line', value: '+8 days', label: 'added to the stay after a fall with injury' },
      { icon: 'ri-money-dollar-circle-line', value: '$14K', label: 'average cost of a fall with injury' },
    ],
    causes: [
      { name: 'Getting up alone at night to use the bathroom', share: 44 },
      { name: 'New medicines causing dizziness', share: 21 },
      { name: 'Call bell out of reach', share: 17 },
      { name: 'Other', share: 18 },
    ],
    actions: [
      { task: 'Hourly rounding from midnight to 6 am', owner: 'Night sister', week: 'Week 2' },
      { task: 'Bed alarms for patients flagged as high risk', owner: 'Ward managers', week: 'Week 3' },
      { task: 'Pharmacist review of medicines that cause dizziness', owner: 'Ward pharmacist', week: 'Week 4' },
      { task: 'Write the rounding routine up as a standard procedure', owner: 'Patient safety lead', week: 'Week 5' },
    ],
    result: {
      value: 2.4,
      weeks: 12,
      wins: ['Falls back to their usual level', 'Night falls down by more than half', 'High-risk patients flagged on admission'],
    },
  },
  downtime: {
    context:
      'The plant runs three bottling lines around the clock. Every hour a line stands still costs about 36,000 bottles of output.',
    whyMissed:
      'Stoppages are logged by shift, and each one is short. Added up over a week the hours are climbing, but nobody adds them up until the monthly review.',
    affects: ['Line operators', 'Maintenance engineers', 'Production planners', 'Customers waiting on orders'],
    impact: [
      { icon: 'ri-time-line', value: '2.4 h', label: 'extra lost production a week' },
      { icon: 'ri-money-dollar-circle-line', value: '$21K', label: 'a week in lost output and overtime' },
      { icon: 'ri-truck-line', value: '3', label: 'customer orders delayed last month' },
    ],
    causes: [
      { name: 'Filler service interval stretched to save time', share: 51 },
      { name: 'Worn parts not replaced at service', share: 22 },
      { name: 'Slow changeovers between products', share: 16 },
      { name: 'Other', share: 11 },
    ],
    actions: [
      { task: 'Restore the original filler service interval', owner: 'Maintenance manager', week: 'Week 1' },
      { task: 'Add a weekly 20-minute check on the filler', owner: 'Maintenance technician', week: 'Week 2' },
      { task: 'Keep a stock of the parts that wear fastest', owner: 'Stores', week: 'Week 3' },
      { task: 'Track downtime per machine on the dashboard', owner: 'Production manager', week: 'Week 3' },
    ],
    result: {
      value: 3.7,
      weeks: 8,
      wins: ['Downtime back under the 4-hour target', 'No more long unplanned stops on the filler', 'Service plan written into the control plan'],
    },
  },
  'first-pass-yield': {
    context:
      'The plant welds about 1,800 steel frames a week across six welding cells and two shifts. A frame that fails inspection goes back for grinding and re-welding.',
    whyMissed:
      'Yield is reported as a weekly total for the whole plant. The night shift’s lower yield is diluted by the day shift, so the drop looks small.',
    affects: ['Welders', 'Inspectors', 'Production planners', 'Customers waiting on frames'],
    impact: [
      { icon: 'ri-tools-line', value: '45', label: 'extra frames reworked every week' },
      { icon: 'ri-money-dollar-circle-line', value: '$9K', label: 'a week in rework labour' },
      { icon: 'ri-calendar-close-line', value: '2 days', label: 'added to lead time on busy weeks' },
    ],
    causes: [
      { name: 'Wire feed settings drift as machines warm up', share: 47 },
      { name: 'Worn contact tips not changed', share: 24 },
      { name: 'Parts badly fitted before welding', share: 18 },
      { name: 'Other', share: 11 },
    ],
    actions: [
      { task: 'Check welder settings at the start of every shift', owner: 'Cell leaders', week: 'Week 1' },
      { task: 'Fit a simple gauge to each machine', owner: 'Maintenance', week: 'Week 1' },
      { task: 'Change contact tips on a fixed schedule', owner: 'Welders', week: 'Week 2' },
      { task: 'Add both checks to the shift-start SOP', owner: 'Production engineer', week: 'Week 2' },
    ],
    result: {
      value: 96.4,
      weeks: 5,
      wins: ['First-pass yield above the 96% target', 'Night shift now matches days', 'Rework hours cut by two thirds'],
    },
  },
  inventory: {
    context:
      'The wholesaler stocks about 12,000 products across two warehouses. Around 300 fast-moving items make up most of the orders.',
    whyMissed:
      'Reorder points were set a year ago and are reviewed once a year. Demand for the top items has grown since, but the system keeps ordering for last year’s volumes.',
    affects: ['Customers whose orders are short', 'Buyers', 'Warehouse teams', 'Sales reps'],
    impact: [
      { icon: 'ri-shopping-cart-line', value: '1 in 30', label: 'order lines now go out short' },
      { icon: 'ri-money-dollar-circle-line', value: '$85K', label: 'a month in lost or delayed sales' },
      { icon: 'ri-user-unfollow-line', value: '4', label: 'regular customers asking for credit notes' },
    ],
    causes: [
      { name: 'Reorder points too low for current demand', share: 53 },
      { name: 'Supplier lead times longer than recorded', share: 22 },
      { name: 'Stock counts wrong in the system', share: 14 },
      { name: 'Other', share: 11 },
    ],
    actions: [
      { task: 'Reset reorder points for the top 300 items from the forecast', owner: 'Inventory planner', week: 'Week 2' },
      { task: 'Update supplier lead times in the system', owner: 'Buyers', week: 'Week 2' },
      { task: 'Cycle-count the top items every week', owner: 'Warehouse manager', week: 'Week 3' },
      { task: 'Hold a monthly forecast review', owner: 'Supply chain lead', week: 'Week 4' },
    ],
    result: {
      value: 98.3,
      weeks: 8,
      wins: ['Fill rate back above the 98% target', 'Safety stock set from a forecast, not a guess', 'Extra stock cost kept within budget'],
    },
  },
  'warehouse-picking': {
    context:
      'The warehouse picks about 26,000 order lines a day. A wrong item means a return, a re-ship and an unhappy customer.',
    whyMissed:
      'Mistakes are recorded as returns days later, often by a different team. Nobody links them back to where the item was stored.',
    affects: ['Customers', 'Pickers', 'Returns team', 'Customer service'],
    impact: [
      { icon: 'ri-arrow-go-back-line', value: '110', label: 'wrong items shipped every day' },
      { icon: 'ri-money-dollar-circle-line', value: '$24', label: 'cost of each return and re-ship' },
      { icon: 'ri-emotion-unhappy-line', value: '+40%', label: 'complaints since the new range arrived' },
    ],
    causes: [
      { name: 'Look-alike products stored side by side', share: 55 },
      { name: 'Labels hard to read on new shelving', share: 19 },
      { name: 'New pickers not yet trained', share: 15 },
      { name: 'Other', share: 11 },
    ],
    actions: [
      { task: 'Move look-alike products at least one bay apart', owner: 'Warehouse supervisor', week: 'Week 1' },
      { task: 'Print larger labels with product photos', owner: 'Operations lead', week: 'Week 2' },
      { task: 'Add a scan check for look-alike items', owner: 'Systems analyst', week: 'Week 3' },
      { task: 'Write a slotting rule for new products', owner: 'Inventory manager', week: 'Week 3' },
    ],
    result: {
      value: 1.8,
      weeks: 6,
      wins: ['Wrong picks back under the target', 'New products slotted correctly from day one', 'Returns cost down by more than half'],
    },
  },
  'loan-processing': {
    context:
      'The lender receives about 1,900 personal loan applications a month through branches and online. Each day of delay raises the chance an applicant goes elsewhere.',
    whyMissed:
      'Applications that bounce back for missing documents restart the clock quietly. The report shows only the final decision time, not how many times a case went round.',
    affects: ['Applicants', 'Loan officers', 'Branch staff', 'Compliance team'],
    impact: [
      { icon: 'ri-user-unfollow-line', value: '12%', label: 'of applicants drop out when decisions take over 4 days' },
      { icon: 'ri-money-dollar-circle-line', value: '$310K', label: 'a month in lost interest income' },
      { icon: 'ri-scales-3-line', value: 'Breach', label: 'of the service promise at 5 days' },
    ],
    causes: [
      { name: 'Applications missing documents bounce back', share: 48 },
      { name: 'Income checks waiting in a queue', share: 24 },
      { name: 'Manual re-keying between systems', share: 16 },
      { name: 'Other', share: 12 },
    ],
    actions: [
      { task: 'Add a document checklist at the start of every application', owner: 'Operations manager', week: 'Week 2' },
      { task: 'Same-day call for any missing item', owner: 'Loan officers', week: 'Week 3' },
      { task: 'Make the checklist a standard procedure', owner: 'Process lead', week: 'Week 3' },
      { task: 'Report rework counts on the scorecard', owner: 'MI analyst', week: 'Week 4' },
    ],
    result: {
      value: 2.9,
      weeks: 9,
      wins: ['Decisions back within the 3-day promise', 'Bounced applications cut by two thirds', 'Full audit trail for compliance'],
    },
  },
  'invoice-processing': {
    context:
      'The finance team pays about 6,500 supplier invoices a month. Many contracts allow 30 days, after which suppliers can charge late fees.',
    whyMissed:
      'Invoices waiting for approval sit in managers’ inboxes, outside the finance system. Finance only sees the delay when the invoice finally comes back.',
    affects: ['Suppliers', 'Accounts payable team', 'Budget-holding managers', 'Finance director'],
    impact: [
      { icon: 'ri-money-dollar-circle-line', value: '$12K', label: 'a month in late-payment fees' },
      { icon: 'ri-percent-line', value: '$40K', label: 'a quarter in early-payment discounts missed' },
      { icon: 'ri-shake-hands-line', value: '3', label: 'suppliers threatening to put the account on hold' },
    ],
    causes: [
      { name: 'Waiting for a manager to approve', share: 51 },
      { name: 'Missing purchase order number', share: 23 },
      { name: 'Price differs from the order', share: 15 },
      { name: 'Other', share: 11 },
    ],
    actions: [
      { task: 'Automation rule: create a task when an invoice waits 5 days', owner: 'AP team lead', week: 'Week 1' },
      { task: 'Raise the approval limit for invoices under $2,000', owner: 'Finance director', week: 'Week 2' },
      { task: 'Data Quality check for missing PO numbers on arrival', owner: 'Finance systems', week: 'Week 2' },
      { task: 'Tell suppliers how to quote PO numbers', owner: 'Procurement', week: 'Week 3' },
    ],
    result: {
      value: 19,
      weeks: 7,
      wins: ['Back under the 20-day target', 'Late fees almost gone', 'Early-payment discounts captured again'],
    },
  },
  'store-layout': {
    context:
      'The retailer has 80 stores and moved 40 of them to a new layout last month. The plan is to change the other 40 next quarter.',
    whyMissed:
      'Sales often dip after a change while shoppers get used to it. The team was ready to wait it out, with no way to tell a settling-in dip from a real problem.',
    affects: ['Shoppers', 'Store managers', 'Merchandising team', 'Regional directors'],
    impact: [
      { icon: 'ri-shopping-bag-line', value: '−15%', label: 'fewer visitors buying in changed stores' },
      { icon: 'ri-money-dollar-circle-line', value: '$540K', label: 'a month in lost sales across 40 stores' },
      { icon: 'ri-store-2-line', value: '40', label: 'more stores due to change next quarter' },
    ],
    causes: [
      { name: 'Best-selling section moved away from the entrance', share: 57 },
      { name: 'New signs hard to follow', share: 21 },
      { name: 'Checkout queue blocks an aisle', share: 12 },
      { name: 'Other', share: 10 },
    ],
    actions: [
      { task: 'Move the best-selling section back near the entrance', owner: 'Merchandising lead', week: 'Week 1' },
      { task: 'Replace the confusing signs', owner: 'Store design', week: 'Week 2' },
      { task: 'Re-test changed against unchanged stores', owner: 'Insights analyst', week: 'Week 4' },
      { task: 'Update the layout plan before the next 40 stores', owner: 'Retail operations', week: 'Week 5' },
    ],
    result: {
      value: 3.5,
      weeks: 6,
      wins: ['Conversion back to target in changed stores', 'Layout fixed before it reached 40 more stores', 'Decision backed by a proper A/B test'],
    },
  },
  'online-returns': {
    context:
      'The shop ships about 40,000 orders a month. Free returns are part of the offer, but each one costs postage, handling and often a discounted resale.',
    whyMissed:
      'Returns are expected to rise in busy seasons, so a higher rate looked normal. The reasons are free-text comments that nobody had time to read.',
    affects: ['Shoppers', 'Returns warehouse', 'Buyers and merchandisers', 'Finance'],
    impact: [
      { icon: 'ri-arrow-go-back-line', value: '1,800', label: 'extra returns a month' },
      { icon: 'ri-money-dollar-circle-line', value: '$11', label: 'average cost of each return' },
      { icon: 'ri-leaf-line', value: '9 t', label: 'extra packaging and transport a year' },
    ],
    causes: [
      { name: 'One brand’s size chart doesn’t match its cut', share: 46 },
      { name: 'Colour looks different from the photo', share: 22 },
      { name: 'Ordered several sizes to try on', share: 19 },
      { name: 'Other', share: 13 },
    ],
    actions: [
      { task: 'Update the size chart for half the brand’s products', owner: 'Product content lead', week: 'Week 1' },
      { task: 'Test returns on changed against unchanged products', owner: 'Insights analyst', week: 'Week 4' },
      { task: 'Roll the new chart out to the rest of the brand', owner: 'Ecommerce manager', week: 'Week 5' },
      { task: 'Retake photos for the worst colour mismatches', owner: 'Studio', week: 'Week 6' },
    ],
    result: {
      value: 18.4,
      weeks: 8,
      wins: ['Returns back near the 18% target', 'Size returns for the brand halved', 'Fix proven on half the range first'],
    },
  },
  'release-errors': {
    context:
      'The company’s API handles about 3 million requests an hour for its customers’ apps. It ships a new release most days.',
    whyMissed:
      'Alerts fire only at 2% errors. A jump to 1.4% is serious for customers but below that line, so on-call would not have been paged.',
    affects: ['Customers’ end users', 'On-call engineers', 'Support team', 'Account managers'],
    impact: [
      { icon: 'ri-error-warning-line', value: '27K', label: 'failed requests an hour' },
      { icon: 'ri-customer-service-2-line', value: '60+', label: 'support tickets in the first hour' },
      { icon: 'ri-file-shield-line', value: '99.9%', label: 'uptime promise in customer contracts' },
    ],
    causes: [
      { name: 'One changed endpoint rejecting valid requests', share: 72 },
      { name: 'Timeouts from a slower database query', share: 16 },
      { name: 'Other', share: 12 },
    ],
    actions: [
      { task: 'Roll back the change to the failing endpoint', owner: 'On-call engineer', week: 'Hour 1' },
      { task: 'Add a test for the failing case', owner: 'API team', week: 'Day 1' },
      { task: 'Speed up the slow query', owner: 'Database engineer', week: 'Week 1' },
      { task: 'Send control-chart alerts to the team’s Slack channel', owner: 'Platform lead', week: 'Week 1' },
    ],
    result: {
      value: 0.4,
      weeks: 1,
      wins: ['Caught within the hour, not the next morning', 'Error rate back to normal the same day', 'Unusual releases now flagged automatically'],
    },
  },
  'checkout-speed': {
    context:
      'The shop takes about 9,000 orders a day, almost all on phones. Slow checkouts on mobile data are where most shoppers give up.',
    whyMissed:
      'Each release added a tenth of a second or so. No single release looked bad, and the alert only fires at 3 seconds.',
    affects: ['Shoppers on mobile', 'Web developers', 'Marketing team', 'Ecommerce director'],
    impact: [
      { icon: 'ri-shopping-cart-line', value: '−7%', label: 'conversion for every extra second at checkout' },
      { icon: 'ri-money-dollar-circle-line', value: '$190K', label: 'a month in abandoned baskets' },
      { icon: 'ri-smartphone-line', value: '82%', label: 'of checkouts happen on phones' },
    ],
    causes: [
      { name: 'Unused tracking scripts loading on checkout', share: 44 },
      { name: 'Large uncompressed images', share: 31 },
      { name: 'Extra API calls added for a new feature', share: 15 },
      { name: 'Other', share: 10 },
    ],
    actions: [
      { task: 'Remove two unused tracking scripts', owner: 'Frontend lead', week: 'Week 1' },
      { task: 'Compress and resize checkout images', owner: 'Web developer', week: 'Week 1' },
      { task: 'Combine the new feature’s API calls into one', owner: 'Backend developer', week: 'Week 2' },
      { task: 'Automation rule: task when load time passes 2.2 s', owner: 'Engineering manager', week: 'Week 2' },
    ],
    result: {
      value: 1.7,
      weeks: 3,
      wins: ['Checkout faster than the 1.8-second target', 'Creep caught before shoppers gave up', 'Every future slowdown raises a task'],
    },
  },
  'customer-service': {
    context:
      'The contact centre takes about 5,000 calls a day with 120 agents. A new product launch has brought in more calls than the rota was built for.',
    whyMissed:
      'The daily abandonment rate looks only slightly high because quiet afternoons balance busy mornings. The Monday morning spike disappears in the average.',
    affects: ['Customers calling for help', 'Contact-centre agents', 'Team leaders', 'Product team'],
    impact: [
      { icon: 'ri-phone-line', value: '340', label: 'callers a day hang up before reaching someone' },
      { icon: 'ri-emotion-unhappy-line', value: '−9 pts', label: 'satisfaction score drop on Mondays' },
      { icon: 'ri-repeat-line', value: '1 in 3', label: 'abandoned callers try again, adding to the queue' },
    ],
    causes: [
      { name: 'Too few agents on Monday mornings', share: 45 },
      { name: 'Extra calls about the new product', share: 30 },
      { name: 'Long calls while agents look up answers', share: 15 },
      { name: 'Other', share: 10 },
    ],
    actions: [
      { task: 'Add two agents to Monday mornings', owner: 'Workforce planner', week: 'Week 1' },
      { task: 'Offer callers a callback when the wait passes 3 minutes', owner: 'Telephony lead', week: 'Week 2' },
      { task: 'Write a product FAQ for agents', owner: 'Product team', week: 'Week 2' },
      { task: 'Make the callback process a standard procedure', owner: 'Operations manager', week: 'Week 3' },
    ],
    result: {
      value: 4.6,
      weeks: 4,
      wins: ['Abandoned calls back under 5%', 'Rota tested in a simulation before changing shifts', 'Callback keeps peak queues short'],
    },
  },
  'field-service': {
    context:
      'The company sends 150 technicians to about 1,100 homes a day to repair boilers and heating. A second visit doubles the cost of the job.',
    whyMissed:
      'Jobs are closed as complete when the second visit fixes them. Unless someone counts repeat visits, the job looks like a success.',
    affects: ['Customers without heating', 'Technicians', 'Schedulers', 'Parts and stores team'],
    impact: [
      { icon: 'ri-repeat-line', value: '240', label: 'second visits a day' },
      { icon: 'ri-money-dollar-circle-line', value: '$95', label: 'cost of each extra visit' },
      { icon: 'ri-temp-cold-line', value: '2 days', label: 'average extra wait for customers' },
    ],
    causes: [
      { name: 'Right part not in the van', share: 52 },
      { name: 'Booking didn’t capture the boiler model', share: 21 },
      { name: 'Job needed a specialist', share: 15 },
      { name: 'Other', share: 12 },
    ],
    actions: [
      { task: 'Add the five most-needed parts to every van', owner: 'Stores manager', week: 'Week 1' },
      { task: 'Ask for the boiler model when booking', owner: 'Contact-centre lead', week: 'Week 1' },
      { task: 'Route specialist jobs to trained technicians', owner: 'Scheduling lead', week: 'Week 2' },
      { task: 'Publish the new van stock list as a standard procedure', owner: 'Field operations manager', week: 'Week 2' },
    ],
    result: {
      value: 86,
      weeks: 6,
      wins: ['First-time fix above the 85% target', 'Second visits cut by a third', 'Effect estimated with What-If before spending on stock'],
    },
  },
  permits: {
    context:
      'The council’s planning team handles about 320 building permit applications a month, from home extensions to new shops.',
    whyMissed:
      'Applications move between officers, inspectors and committees in different systems. Each step reports its own times, but nobody sees the full journey.',
    affects: ['Residents and builders', 'Planning officers', 'Building inspectors', 'Councillors'],
    impact: [
      { icon: 'ri-file-list-3-line', value: '180', label: 'applications waiting at any time' },
      { icon: 'ri-scales-3-line', value: '45 days', label: 'legal deadline the council must meet' },
      { icon: 'ri-chat-1-line', value: '2×', label: 'complaints to councillors this spring' },
    ],
    causes: [
      { name: 'Waiting for a site inspection', share: 49 },
      { name: 'Incomplete applications sent back', share: 24 },
      { name: 'Waiting for a committee date', share: 15 },
      { name: 'Other', share: 12 },
    ],
    actions: [
      { task: 'Add 20 inspection slots a week', owner: 'Building control manager', week: 'Week 2' },
      { task: 'Let simple cases skip the site inspection', owner: 'Head of planning', week: 'Week 3' },
      { task: 'Add an online completeness check to the form', owner: 'Digital services', week: 'Week 4' },
      { task: 'Write the skip-inspection rules up as a procedure', owner: 'Planning lead', week: 'Week 4' },
    ],
    result: {
      value: 28,
      weeks: 10,
      wins: ['Decisions back under the 30-day target', 'Backlog of waiting applications cleared', 'Councillors see the figures on the dashboard'],
    },
  },
  'outage-restoration': {
    context:
      'The network serves about 900,000 homes and businesses. It handles around 70 unplanned outages a week, from storm damage to failed cables.',
    whyMissed:
      'Restoration times vary a lot with the weather, so a slow week can always be blamed on storms. A steady rise underneath took months to show.',
    affects: ['Homes and businesses without power', 'Field crews', 'Control room', 'Regulator'],
    impact: [
      { icon: 'ri-flashlight-line', value: '18 min', label: 'longer without power per outage' },
      { icon: 'ri-money-dollar-circle-line', value: '$2.1M', label: 'a year in regulatory penalties at 120 minutes' },
      { icon: 'ri-home-4-line', value: '7,000', label: 'customers affected each week' },
    ],
    causes: [
      { name: 'Long travel to a growing area far from the depot', share: 47 },
      { name: 'Waiting for the right equipment', share: 22 },
      { name: 'Dispatch sending the nearest crew, not the free one', share: 18 },
      { name: 'Other', share: 13 },
    ],
    actions: [
      { task: 'Move two crews to a new base in the growing area', owner: 'Field operations manager', week: 'Week 3' },
      { task: 'Stock that base with common spares', owner: 'Logistics lead', week: 'Week 3' },
      { task: 'Update dispatch rules to send the first free crew', owner: 'Control room manager', week: 'Week 2' },
      { task: 'Write the new dispatch rules up as a procedure', owner: 'Operations lead', week: 'Week 4' },
    ],
    result: {
      value: 87,
      weeks: 8,
      wins: ['Restoration back under the 90-minute target', 'Well clear of the regulator’s limit', 'Crew move tested in a simulation first'],
    },
  },
  'sepsis-bundle': {
    context:
      'The hospital treats about 110 patients with suspected sepsis a month, a third of them on wards rather than in the emergency department. Every hour without antibiotics raises the risk of death.',
    whyMissed:
      'The emergency department’s own figures still look good. The drop is on the wards, which report sepsis cases on paper and only once a month.',
    affects: ['Patients with sepsis', 'Ward nurses', 'Junior doctors', 'Pharmacy'],
    impact: [
      { icon: 'ri-heart-pulse-line', value: '23', label: 'patients a month waiting more than an hour' },
      { icon: 'ri-hotel-bed-line', value: '+3 days', label: 'longer stay when treatment is late' },
      { icon: 'ri-government-line', value: 'National', label: 'sepsis audit the hospital reports to' },
    ],
    causes: [
      { name: 'Antibiotics not stocked on the ward', share: 43 },
      { name: 'Sepsis not flagged at nursing handover', share: 26 },
      { name: 'Waiting for a doctor to prescribe', share: 19 },
      { name: 'Other', share: 12 },
    ],
    actions: [
      { task: 'Stock first-dose antibiotics in every ward cupboard', owner: 'Pharmacy lead', week: 'Week 2' },
      { task: 'Add a sepsis flag to the nursing handover sheet', owner: 'Nurse educator', week: 'Week 2' },
      { task: 'Let nurses start antibiotics under an agreed protocol', owner: 'Sepsis lead', week: 'Week 4' },
      { task: 'Publish the ward sepsis pathway in the SOP Builder', owner: 'Quality lead', week: 'Week 5' },
    ],
    result: {
      value: 91,
      weeks: 10,
      wins: ['Above the 90% target again', 'Ward patients now treated as fast as in ED', 'Same pathway on every ward'],
    },
  },
  'discharge-before-noon': {
    context:
      'The 500-bed hospital discharges about 120 patients a day. Most leave between 3 and 6pm, just as emergency admissions peak.',
    whyMissed:
      'The daily discharge count looks normal, because the same number of patients still go home. It is the time of day that has moved, and nobody tracks it ward by ward.',
    affects: ['Patients waiting for a bed', 'Emergency department', 'Ward nurses', 'Bed managers'],
    impact: [
      { icon: 'ri-time-line', value: '4.5 h', label: 'average wait in ED for a bed in the afternoon' },
      { icon: 'ri-hotel-bed-line', value: '30', label: 'beds still full at 2pm that could be free' },
      { icon: 'ri-calendar-close-line', value: '6', label: 'planned operations cancelled a week for lack of beds' },
    ],
    causes: [
      { name: 'Waiting for take-home medicines', share: 41 },
      { name: 'Transport booked for the afternoon', share: 24 },
      { name: 'Discharge letter written after the ward round', share: 21 },
      { name: 'Other', share: 14 },
    ],
    actions: [
      { task: 'Hold a 9am board round on every ward', owner: 'Ward managers', week: 'Week 1' },
      { task: 'Order take-home medicines the day before', owner: 'Ward pharmacist', week: 'Week 1' },
      { task: 'Book transport for the morning', owner: 'Discharge coordinator', week: 'Week 2' },
      { task: 'Write the board round up as a standard procedure', owner: 'Patient flow lead', week: 'Week 2' },
    ],
    result: {
      value: 36,
      weeks: 6,
      wins: ['Morning discharges above the 35% target', 'Beds free in time for the afternoon rush', 'The routine holds at weekends too'],
    },
  },
  'medication-errors': {
    context:
      'Nurses give about 40,000 doses of medicine a week across 18 wards. Most errors cause no harm, but a missed or wrong dose of a high-risk drug can.',
    whyMissed:
      'Each error is reported and reviewed on its own. The reviews find a different small reason each time, so the overall rise and its common pattern go unseen.',
    affects: ['Patients', 'Ward nurses', 'Pharmacists', 'Medicines safety committee'],
    impact: [
      { icon: 'ri-capsule-line', value: '80', label: 'reported errors a week at the current rate' },
      { icon: 'ri-shield-cross-line', value: '1 in 10', label: 'involve a high-risk medicine' },
      { icon: 'ri-file-list-3-line', value: 'Review', label: 'for every error, taking nurse and pharmacist time' },
    ],
    causes: [
      { name: 'Nurse interrupted during the drug round', share: 39 },
      { name: 'Medicine not available on the ward', share: 25 },
      { name: 'Unclear or changed prescription', share: 22 },
      { name: 'Other', share: 14 },
    ],
    actions: [
      { task: 'Introduce “do not disturb” tabards on drug rounds', owner: 'Ward managers', week: 'Week 2' },
      { task: 'Second nurse check for high-risk medicines', owner: 'Medicines safety nurse', week: 'Week 3' },
      { task: 'Daily top-up of the most-missed medicines', owner: 'Pharmacy technician', week: 'Week 3' },
      { task: 'Write the new drug round up as a standard procedure', owner: 'Chief pharmacist', week: 'Week 5' },
    ],
    result: {
      value: 1.0,
      weeks: 12,
      wins: ['Error rate back to its usual level', 'Interruptions on drug rounds cut sharply', 'High-risk medicines always double-checked'],
    },
  },
  'clinic-no-shows': {
    context:
      'The hospital runs about 30,000 outpatient appointments a month across 40 clinics. A missed slot is a consultant’s time lost, and the patient still needs to be seen.',
    whyMissed:
      'Each clinic overbooks a little to cover missed slots, so clinics still look full. The extra misses show up only as longer waiting lists months later.',
    affects: ['Patients on waiting lists', 'Consultants', 'Clinic booking staff', 'Hospital managers'],
    impact: [
      { icon: 'ri-calendar-close-line', value: '3,500', label: 'appointments missed a month' },
      { icon: 'ri-money-dollar-circle-line', value: '$560K', label: 'a month in clinic time lost' },
      { icon: 'ri-hourglass-line', value: '+2 weeks', label: 'added to the average wait for a first appointment' },
    ],
    causes: [
      { name: 'Booked more than six weeks ahead and forgotten', share: 42 },
      { name: 'Letter sent to an old address', share: 23 },
      { name: 'No easy way to cancel or rebook', share: 21 },
      { name: 'Other', share: 14 },
    ],
    actions: [
      { task: 'Call patients flagged as likely to miss, three days ahead', owner: 'Booking team lead', week: 'Week 1' },
      { task: 'Automation rule: build the daily call list as a task', owner: 'Outpatient manager', week: 'Week 1' },
      { task: 'Check contact details at every visit', owner: 'Reception staff', week: 'Week 2' },
      { task: 'Offer freed slots to patients on the waiting list', owner: 'Booking team', week: 'Week 3' },
    ],
    result: {
      value: 8.1,
      weeks: 8,
      wins: ['Missed appointments back near the 8% target', 'Freed slots go to patients on the waiting list', 'Calls focused on the patients most likely to miss'],
    },
  },
  'claim-denials': {
    context:
      'The hospital group submits about 45,000 insurance claims a month. A denied claim takes staff time to fix and delays payment by weeks.',
    whyMissed:
      'Denials are worked one by one by the billing team, who fix and resend them. Nobody counts the reasons, so the rise looks like a busier workload rather than a problem.',
    affects: ['Billing team', 'Front-desk registration staff', 'Patients who get unexpected bills', 'Finance director'],
    impact: [
      { icon: 'ri-file-warning-line', value: '4,000', label: 'claims denied a month' },
      { icon: 'ri-money-dollar-circle-line', value: '$3.2M', label: 'held up in denied claims at any time' },
      { icon: 'ri-time-line', value: '$25', label: 'staff cost to fix and resend each claim' },
    ],
    causes: [
      { name: 'Missing prior authorisation', share: 38 },
      { name: 'Wrong patient or insurance details', share: 29 },
      { name: 'Missing or wrong procedure codes', share: 19 },
      { name: 'Other', share: 14 },
    ],
    actions: [
      { task: 'Data Quality check for missing details before sending', owner: 'Revenue cycle analyst', week: 'Week 1' },
      { task: 'Automation rule: create a task for each flagged claim', owner: 'Billing manager', week: 'Week 2' },
      { task: 'Check authorisation when the appointment is booked', owner: 'Scheduling lead', week: 'Week 3' },
      { task: 'Update the registration checklist in the SOP Builder', owner: 'Front-desk supervisor', week: 'Week 3' },
    ],
    result: {
      value: 4.8,
      weeks: 9,
      wins: ['First-pass denials under the 5% target', 'Problems caught before claims go out', 'Cash arrives weeks sooner'],
    },
  },
  'radiology-turnaround': {
    context:
      'The department performs about 900 CT and MRI scans a week for inpatients. Many patients can’t start treatment or go home until the report is back.',
    whyMissed:
      'Urgent scans are still reported quickly, so the most visible cases look fine. Routine inpatient scans done in the evening wait overnight, and that delay is spread across many wards.',
    affects: ['Inpatients waiting for results', 'Ward doctors', 'Radiologists', 'Bed managers'],
    impact: [
      { icon: 'ri-scan-2-line', value: '260', label: 'scans a week waiting more than 12 hours' },
      { icon: 'ri-hotel-bed-line', value: '+0.6 days', label: 'added to stays while results are awaited' },
      { icon: 'ri-money-dollar-circle-line', value: '$48K', label: 'a week in extra bed days' },
    ],
    causes: [
      { name: 'Evening scans waiting until the next morning', share: 47 },
      { name: 'Urgent and routine scans mixed on one worklist', share: 23 },
      { name: 'Too little weekend reporting cover', share: 18 },
      { name: 'Other', share: 12 },
    ],
    actions: [
      { task: 'Add an evening reporting session, Monday to Friday', owner: 'Clinical director', week: 'Week 3' },
      { task: 'Sort the worklist so urgent inpatient scans come first', owner: 'PACS manager', week: 'Week 1' },
      { task: 'Add a Saturday morning reporting session', owner: 'Radiology manager', week: 'Week 4' },
      { task: 'Write the worklist rules up as a standard procedure', owner: 'Lead radiographer', week: 'Week 4' },
    ],
    result: {
      value: 5.6,
      weeks: 8,
      wins: ['Turnaround back under the 6-hour target', 'Evening scans reported the same night', 'Rota change compared with What-If first'],
    },
  },
  'equipment-effectiveness': {
    context:
      'The robot cell assembles about 2,400 units a shift on two shifts. It is the plant’s bottleneck, so every minute it loses is output the whole plant loses.',
    whyMissed:
      'Maintenance logs only record stops over five minutes. The cell is losing time in hundreds of 30-second stops that nobody writes down.',
    affects: ['Line operators', 'Maintenance team', 'Production planners', 'Customers waiting on orders'],
    impact: [
      { icon: 'ri-time-line', value: '7 h', label: 'of output lost a week compared with target' },
      { icon: 'ri-money-dollar-circle-line', value: '$38K', label: 'a week in lost output and overtime' },
      { icon: 'ri-truck-line', value: '4', label: 'customer shipments late last month' },
    ],
    causes: [
      { name: 'Short stops when parts jam in the feeder', share: 46 },
      { name: 'Running below rated speed', share: 23 },
      { name: 'Slow restarts after breaks', share: 17 },
      { name: 'Other', share: 14 },
    ],
    actions: [
      { task: 'Redesign the feeder guide to stop parts jamming', owner: 'Process engineer', week: 'Week 3' },
      { task: 'Add a sensor that clears jams automatically', owner: 'Controls engineer', week: 'Week 4' },
      { task: 'Clean the feeder at the start of each shift', owner: 'Cell operators', week: 'Week 2' },
      { task: 'Write the cleaning routine up as a standard procedure', owner: 'Production manager', week: 'Week 2' },
    ],
    result: {
      value: 81,
      weeks: 9,
      wins: ['OEE back above the 80% target', 'Short stops cut by more than half', 'Hidden losses now counted automatically'],
    },
  },
  'changeover-time': {
    context:
      'The plant has 14 moulding machines and makes about 300 different products. Each machine changes product two or three times a day.',
    whyMissed:
      'Each changeover is only a little longer than it used to be, and the time is booked as planned downtime. Nobody compares it with the 40-minute standard any more.',
    affects: ['Setters and operators', 'Production planners', 'Warehouse', 'Customers wanting small orders'],
    impact: [
      { icon: 'ri-time-line', value: '14 h', label: 'a week of extra machine downtime' },
      { icon: 'ri-archive-stack-line', value: '+18%', label: 'more stock held because of bigger batches' },
      { icon: 'ri-money-dollar-circle-line', value: '$26K', label: 'a month in lost capacity' },
    ],
    causes: [
      { name: 'Heating the new mould after the machine stops', share: 41 },
      { name: 'Looking for tools and clamps', share: 28 },
      { name: 'Trial shots to get the settings right', share: 19 },
      { name: 'Other', share: 12 },
    ],
    actions: [
      { task: 'Preheat the next mould while the machine is running', owner: 'Setter team lead', week: 'Week 1' },
      { task: 'Put a tool trolley at every machine', owner: 'Maintenance', week: 'Week 1' },
      { task: 'Standardise clamps across all moulds', owner: 'Tooling engineer', week: 'Week 3' },
      { task: 'Record settings for each mould so trial shots are fewer', owner: 'Process technician', week: 'Week 2' },
    ],
    result: {
      value: 34,
      weeks: 5,
      wins: ['Changeovers faster than the 40-minute target', 'Smaller batches and less stock', 'Same steps on every shift'],
    },
  },
  'supplier-quality': {
    context:
      'The plant buys about 900,000 parts a month from 60 suppliers. Bad parts found at inspection are returned; ones that slip through stop the assembly line.',
    whyMissed:
      'Rejects are logged at goods-in and returned the same day. Each return is routine, so nobody sees one supplier’s rate climbing.',
    affects: ['Goods-in inspectors', 'Assembly line', 'Supplier quality engineers', 'Purchasing'],
    impact: [
      { icon: 'ri-delete-bin-line', value: '13,500', label: 'parts rejected a month' },
      { icon: 'ri-time-line', value: '3 h', label: 'of line stoppage last month from bad parts' },
      { icon: 'ri-file-warning-line', value: '1', label: 'customer complaint traced to a bought-in part' },
    ],
    causes: [
      { name: 'One supplier: hole diameter out of tolerance', share: 58 },
      { name: 'Damage in transport', share: 18 },
      { name: 'Wrong part revision delivered', share: 13 },
      { name: 'Other', share: 11 },
    ],
    actions: [
      { task: 'Supplier replaces the worn drilling tool', owner: 'Supplier quality engineer', week: 'Week 1' },
      { task: 'Supplier adds a hole check before shipping', owner: 'Supplier quality engineer', week: 'Week 2' },
      { task: 'Check every delivery of that part until it recovers', owner: 'Goods-in inspector', week: 'Week 1' },
      { task: 'Automation rule: task when a supplier passes 1% rejects', owner: 'Quality manager', week: 'Week 2' },
    ],
    result: {
      value: 0.5,
      weeks: 6,
      wins: ['Rejects back to the 0.5% target', 'No more line stops from bought-in parts', 'Next supplier problem flagged at 1%'],
    },
  },
  'energy-per-unit': {
    context:
      'The mill produces about 18,000 tonnes of steel a week in an electric arc furnace. Electricity is its biggest cost after scrap metal.',
    whyMissed:
      'Energy is reported as a monthly bill, weeks after it is used. Each month looked a little higher, which was put down to prices and the weather.',
    affects: ['Furnace and caster crews', 'Production planners', 'Energy manager', 'Finance and sustainability teams'],
    impact: [
      { icon: 'ri-flashlight-line', value: '900 MWh', label: 'extra electricity a week' },
      { icon: 'ri-money-dollar-circle-line', value: '$95K', label: 'a week in extra energy cost' },
      { icon: 'ri-leaf-line', value: '+360 t', label: 'more CO₂ a week' },
    ],
    causes: [
      { name: 'Long waits between melting and casting', share: 48 },
      { name: 'Furnace lid left open while waiting', share: 21 },
      { name: 'Wetter scrap needing more energy', share: 18 },
      { name: 'Other', share: 13 },
    ],
    actions: [
      { task: 'Schedule casting so the caster is ready when each melt finishes', owner: 'Production planner', week: 'Week 2' },
      { task: 'Keep the furnace lid closed during waits', owner: 'Furnace shift leaders', week: 'Week 1' },
      { task: 'Store scrap under cover in wet weather', owner: 'Yard manager', week: 'Week 4' },
      { task: 'Write the waiting rules up as a standard procedure', owner: 'Operations manager', week: 'Week 2' },
    ],
    result: {
      value: 398,
      weeks: 8,
      wins: ['Energy per tonne at the 400 kWh target', 'Well inside the energy contract', 'Lower carbon per tonne'],
    },
  },
  'workplace-injuries': {
    context:
      'The plant has about 650 people across three shifts. Most injuries are minor, but each one is a warning that a serious one could follow.',
    whyMissed:
      'Each incident is investigated on its own, and each investigation blames the individual. The common thread, the same task on the same machines, never comes up.',
    affects: ['Operators', 'Shift supervisors', 'Health and safety team', 'Plant manager'],
    impact: [
      { icon: 'ri-first-aid-kit-line', value: '10', label: 'recordable injuries a month at the current rate' },
      { icon: 'ri-calendar-close-line', value: '45', label: 'working days lost last quarter' },
      { icon: 'ri-government-line', value: 'Audit', label: 'by the safety regulator due this year' },
    ],
    causes: [
      { name: 'Clearing jams by hand on two packing machines', share: 44 },
      { name: 'Lifting heavy cartons', share: 24 },
      { name: 'Slips near the wash-down area', share: 17 },
      { name: 'Other', share: 15 },
    ],
    actions: [
      { task: 'Add a jam-clearing tool and guard interlock to both machines', owner: 'Maintenance engineer', week: 'Week 2' },
      { task: 'Retrain operators on the safe method', owner: 'Shift supervisors', week: 'Week 2' },
      { task: 'Install a lift assist for heavy cartons', owner: 'Engineering manager', week: 'Week 5' },
      { task: 'Add the safe method to induction training', owner: 'Health and safety lead', week: 'Week 3' },
    ],
    result: {
      value: 1.4,
      weeks: 12,
      wins: ['Injury rate below the 1.5 target', 'No hand injuries on the packing lines since', 'Every change recorded for the regulator'],
    },
  },
  'fill-weight': {
    context:
      'The bakery packs about 1.2 million packs of pastries a week. By law no pack can be underweight, so operators tend to set the depositor high to be safe.',
    whyMissed:
      'The checkweigher only rejects underweight packs. Overweight packs pass without comment, so the extra product given away never shows up as a problem.',
    affects: ['Line operators', 'Production manager', 'Finance', 'Trading standards compliance'],
    impact: [
      { icon: 'ri-money-dollar-circle-line', value: '$22K', label: 'a week in product given away' },
      { icon: 'ri-scales-3-line', value: '2.4%', label: 'extra weight in every pack' },
      { icon: 'ri-delete-bin-line', value: '9 t', label: 'of product given away a month' },
    ],
    causes: [
      { name: 'Depositor turned up after rejects and not turned back', share: 52 },
      { name: 'No guidance on when to adjust', share: 23 },
      { name: 'Dough density changes between batches', share: 14 },
      { name: 'Other', share: 11 },
    ],
    actions: [
      { task: 'Show a live control chart of pack weights at the line', owner: 'Process engineer', week: 'Week 1' },
      { task: 'Agree a rule for when to adjust the depositor', owner: 'Production manager', week: 'Week 1' },
      { task: 'Automation rule: alert when weights drift 1.5% high', owner: 'Quality lead', week: 'Week 2' },
      { task: 'Write the adjustment rule up as a standard procedure', owner: 'Shift leaders', week: 'Week 2' },
    ],
    result: {
      value: 0.9,
      weeks: 4,
      wins: ['Giveaway under the 1% target', 'No increase in underweight packs', 'Operators adjust only when the chart says so'],
    },
  },
  'freight-cost': {
    context:
      'The wholesaler sends about 260 truckloads a week to 1,400 shops and restaurants. Freight is its second-biggest cost after the goods themselves.',
    whyMissed:
      'Freight is checked against the transport budget, which grew with sales. As a share of sales it was rising, but the budget view hid it.',
    affects: ['Transport planners', 'Warehouse team', 'Customers with order cut-offs', 'Finance'],
    impact: [
      { icon: 'ri-money-dollar-circle-line', value: '$54K', label: 'a week in extra freight cost' },
      { icon: 'ri-truck-line', value: '58%', label: 'average truck fill, down from 74%' },
      { icon: 'ri-leaf-line', value: '+40', label: 'extra truck trips a week' },
    ],
    causes: [
      { name: 'Orders released in small batches through the day', share: 44 },
      { name: 'Small orders not combined on the same route', share: 26 },
      { name: 'Late orders sent as special runs', share: 18 },
      { name: 'Other', share: 12 },
    ],
    actions: [
      { task: 'Release orders in two waves a day', owner: 'Warehouse manager', week: 'Week 2' },
      { task: 'Combine small orders on the same route', owner: 'Transport planner', week: 'Week 2' },
      { task: 'Agree order cut-off times with customers', owner: 'Sales operations', week: 'Week 4' },
      { task: 'Write the wave plan up as a standard procedure', owner: 'Logistics lead', week: 'Week 3' },
    ],
    result: {
      value: 3.9,
      weeks: 8,
      wins: ['Freight back under 4% of sales', 'Trucks leaving fuller', 'Fewer trips for the same volume'],
    },
  },
  'dock-to-stock': {
    context:
      'The distribution centre receives about 120 truckloads a day from 300 suppliers. Until goods are put away, the system can’t use them to fill orders.',
    whyMissed:
      'Receiving staff hit their daily targets, so the team looked busy and productive. The problem was when trucks arrived, not how fast people worked.',
    affects: ['Receiving team', 'Customers waiting for stock', 'Suppliers', 'Inventory planners'],
    impact: [
      { icon: 'ri-inbox-archive-line', value: '1,900', label: 'pallets waiting on the dock each afternoon' },
      { icon: 'ri-shopping-cart-line', value: '2.3%', label: 'of orders short while stock sits on the dock' },
      { icon: 'ri-time-line', value: '+4 h', label: 'longer for goods to be available to sell' },
    ],
    causes: [
      { name: 'Most trucks arriving between 1 and 5pm', share: 49 },
      { name: 'Too few receivers on the afternoon shift', share: 22 },
      { name: 'Missing paperwork holding pallets', share: 17 },
      { name: 'Other', share: 12 },
    ],
    actions: [
      { task: 'Bring back booked arrival slots across the day', owner: 'Inbound manager', week: 'Week 1' },
      { task: 'Move two receivers to the afternoon shift', owner: 'Shift manager', week: 'Week 1' },
      { task: 'Ask suppliers to send paperwork before arrival', owner: 'Supplier manager', week: 'Week 3' },
      { task: 'Share the booking rules with suppliers', owner: 'Inbound coordinator', week: 'Week 2' },
    ],
    result: {
      value: 5.6,
      weeks: 5,
      wins: ['Dock-to-stock under the 6-hour target', 'Afternoon backlog gone', 'Stock available to sell the same day'],
    },
  },
  'forecast-accuracy': {
    context:
      'The company sells about 2,000 products through supermarkets. Its factories plan production four weeks ahead from the forecast.',
    whyMissed:
      'Forecast error is reported as one company-wide figure every quarter. Good forecasts for everyday products hid big misses on promoted ones.',
    affects: ['Demand planners', 'Factories', 'Sales teams', 'Retail customers'],
    impact: [
      { icon: 'ri-archive-stack-line', value: '$2.4M', label: 'in surplus stock of over-forecast products' },
      { icon: 'ri-shopping-cart-line', value: '3.8%', label: 'of retailer orders short on promoted products' },
      { icon: 'ri-delete-bin-line', value: '$180K', label: 'a quarter in short-dated stock written off' },
    ],
    causes: [
      { name: 'Promotions missing from the forecast', share: 47 },
      { name: 'New products forecast from guesses', share: 21 },
      { name: 'Old sales history from discontinued customers', share: 18 },
      { name: 'Other', share: 14 },
    ],
    actions: [
      { task: 'Feed the promotions calendar into the forecast', owner: 'Planning manager', week: 'Week 3' },
      { task: 'Hold a monthly sales and planning meeting', owner: 'Supply chain director', week: 'Week 2' },
      { task: 'Retrain the forecast with promotion weeks marked', owner: 'Demand analyst', week: 'Week 5' },
      { task: 'Clean out history from lost customers', owner: 'Data team', week: 'Week 4' },
    ],
    result: {
      value: 17,
      weeks: 12,
      wins: ['Forecast error under the 18% target', 'Promotions planned with the factories', 'Less surplus stock and fewer shortages'],
    },
  },
  'damaged-shipments': {
    context:
      'The manufacturer ships about 5,500 pallets a week through a third-party warehouse to retailers across the country.',
    whyMissed:
      'Damage claims go to customer service, who issue credits. The warehouse contract tracks only on-time dispatch, so nobody was looking at damage.',
    affects: ['Retail customers', 'Customer service team', 'Warehouse partner', 'Finance'],
    impact: [
      { icon: 'ri-box-3-line', value: '95', label: 'damaged shipments a week' },
      { icon: 'ri-money-dollar-circle-line', value: '$31K', label: 'a week in credits and replacement stock' },
      { icon: 'ri-emotion-unhappy-line', value: '2', label: 'retailers threatening to charge for refused loads' },
    ],
    causes: [
      { name: 'Lighter stretch wrap at the new warehouse', share: 45 },
      { name: 'Heavy cartons stacked on light ones', share: 25 },
      { name: 'Forklift damage during loading', share: 18 },
      { name: 'Other', share: 12 },
    ],
    actions: [
      { task: 'Switch back to the heavier stretch wrap', owner: 'Warehouse operations lead', week: 'Week 1' },
      { task: 'Add corner boards to mixed pallets', owner: 'Warehouse supervisor', week: 'Week 1' },
      { task: 'Write pallet-building rules with photos', owner: 'Logistics manager', week: 'Week 2' },
      { task: 'Add damage rate to the warehouse contract review', owner: 'Procurement', week: 'Week 4' },
    ],
    result: {
      value: 0.7,
      weeks: 6,
      wins: ['Damage below the 0.8% target', 'Credits to retailers down by more than half', 'Damage now part of the warehouse review'],
    },
  },
  'cold-chain': {
    context:
      'The distributor runs 85 chilled trailers making about 1,600 drops a day to shops and cafés. Products that warm up must be thrown away.',
    whyMissed:
      'Temperature logs are downloaded only when a customer complains. Most short breaches were never looked at, so the rise went unnoticed.',
    affects: ['Drivers', 'Stores receiving chilled goods', 'Food safety team', 'Customers buying the products'],
    impact: [
      { icon: 'ri-temp-hot-line', value: '56', label: 'loads a day above the safe temperature' },
      { icon: 'ri-delete-bin-line', value: '$19K', label: 'a week in stock thrown away' },
      { icon: 'ri-shield-cross-line', value: 'Risk', label: 'of a food safety incident and recall' },
    ],
    causes: [
      { name: 'Doors left open while waiting to unload', share: 46 },
      { name: 'Trailers loaded before they were cold', share: 23 },
      { name: 'Long multi-drop routes in summer', share: 18 },
      { name: 'Other', share: 13 },
    ],
    actions: [
      { task: 'Fit strip curtains to every trailer', owner: 'Fleet manager', week: 'Week 2' },
      { task: 'Book unloading slots at the 20 busiest stores', owner: 'Customer operations', week: 'Week 3' },
      { task: 'Pre-cool trailers before loading', owner: 'Night shift lead', week: 'Week 1' },
      { task: 'Automation rule: alert when any trailer warms up', owner: 'Transport desk lead', week: 'Week 2' },
    ],
    result: {
      value: 1.3,
      weeks: 7,
      wins: ['Breaches under the 1.5% target', 'Much less stock thrown away', 'Every breach recorded for food safety audits'],
    },
  },
  'order-to-ship': {
    context:
      'The fulfilment centre ships about 30,000 online orders a day for several brands. Orders that miss the evening courier wait until the next day.',
    whyMissed:
      'Picking rates are measured closely and look good. Packing is measured only as a total for the day, so the queue building up there went unnoticed.',
    affects: ['Online shoppers', 'Packing team', 'Brands using the service', 'Customer service'],
    impact: [
      { icon: 'ri-timer-flash-line', value: '1 in 4', label: 'orders miss the next-day promise' },
      { icon: 'ri-customer-service-2-line', value: '+60%', label: '“where is my order” calls' },
      { icon: 'ri-money-dollar-circle-line', value: '$27K', label: 'a week in refunds of delivery fees' },
    ],
    causes: [
      { name: 'One packing line for all order sizes', share: 47 },
      { name: 'Courier collection too early in the evening', share: 23 },
      { name: 'Packing materials running out', share: 17 },
      { name: 'Other', share: 13 },
    ],
    actions: [
      { task: 'Add a second packing line for single-item orders', owner: 'Operations manager', week: 'Week 4' },
      { task: 'Move the courier collection to later in the evening', owner: 'Transport coordinator', week: 'Week 2' },
      { task: 'Top up packing materials every two hours', owner: 'Shift leaders', week: 'Week 1' },
      { task: 'Write the new packing routine up as a procedure', owner: 'Continuous improvement lead', week: 'Week 4' },
    ],
    result: {
      value: 11,
      weeks: 9,
      wins: ['Dispatch under the 12-hour promise', 'Ready for peak season', 'Fewer calls about late orders'],
    },
  },
  'staff-utilisation': {
    context:
      'The hospital has 24 adult wards and about 1,100 registered nurses. Each shift, the staffing office balances rostered hours against how much care patients need.',
    whyMissed:
      'Across the hospital, utilisation looks only a little high, because quieter wards balance out busy ones. The strain sits on a few wards at particular times, and it shows up as missed breaks and agency bookings rather than in one report.',
    affects: ['Ward nurses', 'Patients', 'Ward managers', 'The staffing office', 'Finance'],
    impact: [
      { icon: 'ri-time-line', value: '1 in 3', label: 'shifts on busy wards with a missed break' },
      { icon: 'ri-user-unfollow-line', value: '+4 pts', label: 'rise in nurse turnover over the year' },
      { icon: 'ri-money-dollar-circle-line', value: '$62K', label: 'a week spent on agency nurses' },
    ],
    causes: [
      { name: 'Rotas set by habit, not by patient need', share: 41 },
      { name: 'Spare hours stuck on quieter wards', share: 27 },
      { name: 'Gaps filled late, so agency is booked', share: 19 },
      { name: 'Other', share: 13 },
    ],
    actions: [
      { task: 'Set each ward’s rota from forecast patient need', owner: 'Deputy chief nurse', week: 'Week 2' },
      { task: 'Create a float pool from quieter surgical wards', owner: 'Head of nursing, surgery', week: 'Week 3' },
      { task: 'Book bank staff 48 hours ahead, before agency', owner: 'Staffing office manager', week: 'Week 1' },
      { task: 'Hold a daily 9am staffing huddle with ward managers', owner: 'Matron', week: 'Week 2' },
    ],
    result: {
      value: 86.5,
      weeks: 10,
      wins: ['Utilisation back near the 85% plan', 'Agency spending down by about half', 'Fewer missed breaks on the busiest wards'],
    },
  },
};

/**
 * Readings after the fix: a short move from the last reading to the new level,
 * then small ups and downs around it. Fixed numbers, so the chart is the same
 * on every visit.
 */
export function afterReadings(last: number, settled: number): number[] {
  const steps = [0.45, 0.8];
  const wiggle = [0.6, -0.4, 0.3, -0.7, 0.5, -0.2];
  const amp = Math.max(Math.abs(last - settled) * 0.06, Math.abs(settled) * 0.004);
  const round = (v: number) => Math.round(v * 100) / 100;
  return [...steps.map((f) => round(last + (settled - last) * f)), ...wiggle.map((w) => round(settled + w * amp))];
}
