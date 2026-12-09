# Lab inventory – Moodle setup

## 1. Course layout

```
Labs                                        ← section
├─ F5.31 | Automation Lab                   ← subsection (or section, see below)
│    └─ Inventory list                      ← Database, preset lab_inventory_list_preset.zip
└─ C1.01 | Digital Factory Lab
     ├─ Inventory list                      ← Database, preset lab_inventory_list_preset.zip
     ├─ Robot Bookings                      ← existing (move here)
     └─ Station Bookings                    ← existing (move here)

All Inventory List                          ← section
├─ All inventory list                       ← Database, preset lab_inventory_items_preset.zip
└─ Inventory access & approvals             ← Database, preset lab_inventory_access_preset.zip (can be hidden, see 2)
```

**How to build it (Edit mode on):**
1. Rename a section to **Labs** and another to **All Inventory List** (section ⋮ → Edit → Section name).
2. In *Labs*: **Add an activity or resource → Subsection** → name it **F5.31 | Automation Lab**; again for **C1.01 | Digital Factory Lab**.
   *Subsections exist from Moodle 4.5. If you don't see "Subsection", use normal sections named "Labs – F5.31 | Automation Lab" and "Labs – C1.01 | Digital Factory Lab" instead.*
3. In each lab: **Add an activity → Database**, name **Inventory list** → Save → *Presets → Import* → `lab_inventory_list_preset.zip`.
4. Move **Robot Bookings** and **Station Bookings** into *C1.01 | Digital Factory Lab* (drag the ✥ handle, or ⋮ → Move). Their links keep working: the `d=` numbers don't change.
5. In *All Inventory List*: Database **All inventory list** (preset `lab_inventory_items_preset.zip`) and Database **Inventory access & approvals** (preset `lab_inventory_access_preset.zip`).

For every new Database: **Group mode = No groups**.

## 2. Hiding the helper database (optional)
*Inventory access & approvals* is opened through the 👥 button, so students don't need to see it.
⋮ → **Availability → Make available but don't show on course page** (if this option is missing, the site setting "allowstealth" is off – then simply leave it visible; students only see a note there).
Do **not** hide it completely – the pages read it.

## 3. Settings (the d= numbers)
Open each database and note the `d=` in the address bar ("List view").

* **All inventory list** → *Templates → Custom JavaScript*, at the top:
  ```
  var INVENTORY_DB = <d of All inventory list>;
  var ADMIN_DB     = <d of Inventory access & approvals>;
  var LAB_DBS   = { "F5.31": <d of F5.31 Inventory list>, "C1.01": <d of C1.01 Inventory list> };
  var LAB_NAMES = { "F5.31": "Automation Lab", "C1.01": "Digital Factory Lab" };
  ```
* **Each lab's Inventory list** → Custom JavaScript: `lab: "F5.31"` (resp. `"C1.01"`) and `INVENTORY_DB`.
* **Inventory access & approvals** → Custom JavaScript: `INVENTORY_DB`.

A new lab later = one more Inventory list database + one line in `LAB_DBS` and `LAB_NAMES` + group "Lab: …".

## 4. Lab supervisors (only the Competence Field Leader)
Participants → Groups → create **`Lab: F5.31`** and **`Lab: C1.01`** and add the Tutors who supervise that lab.
The Leader is recognised as before (group **Lab Leaders**, the Head role, or permission to manage groups).

## 5. Add items
* **From Excel (.xlsx):** fill the sheet *Items* in `inventory_import_template.xlsx` (one row per item; Lab and Expensive have drop-downs) → save normally →
  All inventory list → **📥 Import from Excel (.xlsx)** → choose the file → check the preview → **Import**.
  Rows already in the inventory (same inventory number, or same name in the same lab) are skipped, so you can keep one master file and re-import it.
* **Manually:** All inventory list → **+ Add item**. Photos are added with ✎ Edit item.

## 6. Permissions to check
* Students: *mod/data:writeentry* in each lab's Inventory list (to book).
* Tutors: *mod/data:writeentry* and *mod/data:manageentries* in Inventory access & approvals.
* Messages use Moodle messaging; e-mail copies depend on each person's notification settings.

## Who can do what
| | Leader | Lab supervisor (Tutor in "Lab: X") | Student |
|---|---|---|---|
| Assign lab supervisors | ✓ (Moodle groups) | – | – |
| Give access to a lab's normal items | ✓ | ✓ (own lab) | – |
| Give access to an expensive item | ✓ | – | – |
| Approve normal-item bookings | ✓ | ✓ (own lab) | – |
| Approve expensive-item bookings | ✓ | – (sees "waits for a Leader's approval") | – |
| Sees which items are "Expensive" | ✓ | ✓ | – |
| Book | ✓ no approval | ✓ (normal items: no approval; expensive: Leader approves) | ✓ with access, waits for approval |

Pending and approved bookings reserve the quantity; rejected ones free it. A changed booking needs approval again.
