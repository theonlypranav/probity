# Process map and assumptions

| Stage | What happens | If it fails |
|---|---|---|
| Receive | Form, PAN card, GST certificate, bank proof, and a certificate of incorporation for a private company | |
| Read | AI copies names, IDs and account details. Numbers must also appear in the PDF's own text, when it has any | Ask for a clear copy |
| Complete | Every document is present and is the right one | Ask for exactly what is missing |
| Cross-check | PAN, GST number, company number (CIN), names, business type and country agree | Vendor corrects it, or a person decides |
| Bank and risk | Who holds the account, and whether an approved or pending vendor uses it | Risk or Finance |
| Decide | Most serious problem wins: Risk, then vendor, then Finance. Otherwise approve | No rule fits: stop and ask |

A vendor is rejected only after Risk confirms fraud. A technical fault stops the case. It never approves.

A messy folder is sorted before the first stage. AI labels each file, code fills in the form and lists what is missing, and a person presses Check.

## Assumptions
1. The buyer is a mid-size Indian company, and its Indian vendors are GST-registered.
2. A foreign vendor always goes to a person after basic checks.
3. GST status comes from a practice register that holds only this demo's made-up vendors. A number it does not list is checked for format and documents only, and the case says so. A live version would call a real GST service and stop if the number was not found. The IFSC is checked for a real bank code, not the branch. The bank account itself is not confirmed with the bank.
4. Expected spend is what the vendor states.
5. The ₹5 lakh limit is an example Finance can change.
6. Messages are drafted, never sent. The vendor's page link works in the browser that checked the vendor, or anywhere once a shared database is connected.
   A vendor in a city Probity does not know is not compared with the GST state.
7. Every vendor and document is made up.
8. Compliance documents: a private company must send its certificate of incorporation. Sole proprietors and partnerships do not have one, so they are not asked. The company number is checked for format, not looked up.
9. The demo has no logins, so one person plays Finance and Risk.
