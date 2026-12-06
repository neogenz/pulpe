"""Builds the free yearly budget templates served from public/downloads/.

Run from landing/ after changing a label or a row:
    uvx --with openpyxl python scripts/generate-budget-templates.py

The workbooks hold labels and formulas only, never amounts: the visitor types
their own figures, so no number on them can go stale.
"""

from pathlib import Path

from openpyxl import Workbook
from openpyxl.formatting.rule import CellIsRule
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

YEAR = 2027
OUT = Path(__file__).resolve().parent.parent / "public" / "downloads"

GREEN = "006E25"
MINT = "EAF6E6"
RED = "B3261E"

LANGS = {
    "de": {
        "file": f"budget-vorlage-schweiz-{YEAR}.xlsx",
        "sheet": f"Jahresbudget {YEAR}",
        "guide_sheet": "Anleitung",
        "title": f"Jahresbudget {YEAR} (CHF)",
        "hint": "Trag deine Beträge in die weissen Felder ein. Summen und «Bleibt» rechnen sich selbst.",
        "months": ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"],
        "year_total": "Total Jahr",
        "per_month": "Ø pro Monat",
        "sections": [
            ("Einnahmen", "Total Einnahmen", ["Nettolohn", "13. Monatslohn", "Bonus", "Nebeneinkommen", "Andere Einnahmen"]),
            ("Fixe Ausgaben (jeden Monat)", "Total fixe Ausgaben", ["Miete oder Hypothek", "Nebenkosten", "Krankenkassenprämie", "Handy und Internet", "ÖV oder Auto", "Hausrat- und Haftpflichtversicherung", "Abos", "Lebensmittel", "Andere fixe Ausgaben"]),
            ("Unregelmässige Ausgaben", "Total unregelmässige Ausgaben", ["Steuern", "Franchise und Selbstbehalt", "Serafe", "Ferien", "Geschenke", "Zahnarzt", "Auto: Service und Versicherung", "Kleider", "Andere"]),
            ("Sparen", "Total Sparen", ["Säule 3a", "Notgroschen", "Sparziel"]),
        ],
        "left": "Bleibt im Monat",
        "cumulated": "Bleibt kumuliert",
        "steps": [
            "1. Trag deinen Nettolohn in jeden Monat ein, den 13. Monatslohn in den Monat, in dem er kommt.",
            "2. Erfasse die fixen Ausgaben, die jeden Monat gleich sind.",
            "3. Setz Steuern, Serafe, Ferien und Geschenke in den Monat, in dem du sie bezahlst.",
            "4. Leg fest, was du jeden Monat sparen willst.",
            "5. Schau auf «Bleibt im Monat»: Ist eine Zahl rot, verschieb oder verteil eine Ausgabe, bevor der Monat kommt.",
        ],
        "pulpe": "Dasselbe ohne Excel, auf dem iPhone und im Web, kostenlos: pulpe.app/de",
    },
    "fr": {
        "file": f"modele-budget-annuel-suisse-{YEAR}.xlsx",
        "sheet": f"Budget {YEAR}",
        "guide_sheet": "Mode d’emploi",
        "title": f"Budget annuel {YEAR} (CHF)",
        "hint": "Saisis tes montants dans les cases blanches. Les totaux et le « reste » se calculent seuls.",
        "months": ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."],
        "year_total": "Total année",
        "per_month": "Moyenne / mois",
        "sections": [
            ("Revenus", "Total des revenus", ["Salaire net", "13e salaire", "Bonus", "Revenu d’appoint", "Autres revenus"]),
            ("Dépenses fixes (chaque mois)", "Total des dépenses fixes", ["Loyer ou hypothèque", "Charges", "Prime d’assurance maladie", "Téléphone et internet", "Transports ou voiture", "Assurance ménage et RC", "Abonnements", "Courses", "Autres dépenses fixes"]),
            ("Dépenses irrégulières", "Total des dépenses irrégulières", ["Impôts", "Franchise et quote-part", "Serafe", "Vacances", "Cadeaux", "Dentiste", "Voiture : service et assurance", "Vêtements", "Autres"]),
            ("Épargne", "Total de l’épargne", ["3e pilier (3a)", "Fonds d’urgence", "Projet d’épargne"]),
        ],
        "left": "Reste du mois",
        "cumulated": "Reste cumulé",
        "steps": [
            "1. Saisis ton salaire net dans chaque mois, et le 13e salaire dans le mois où il tombe.",
            "2. Note les dépenses fixes, identiques chaque mois.",
            "3. Place impôts, Serafe, vacances et cadeaux dans le mois où tu les paies.",
            "4. Fixe ce que tu veux épargner chaque mois.",
            "5. Regarde « Reste du mois » : si un chiffre est rouge, déplace ou répartis une dépense avant que le mois arrive.",
        ],
        "pulpe": "La même chose sans Excel, sur iPhone et sur le web, gratuitement : pulpe.app",
    },
    "it": {
        "file": f"modello-budget-annuale-svizzera-{YEAR}.xlsx",
        "sheet": f"Budget {YEAR}",
        "guide_sheet": "Istruzioni",
        "title": f"Budget annuale {YEAR} (CHF)",
        "hint": "Inserisci i tuoi importi nelle caselle bianche. I totali e il «resto» si calcolano da soli.",
        "months": ["Gen", "Feb", "Mar", "Apr", "Mag", "Giu", "Lug", "Ago", "Set", "Ott", "Nov", "Dic"],
        "year_total": "Totale anno",
        "per_month": "Media / mese",
        "sections": [
            ("Entrate", "Totale entrate", ["Salario netto", "Tredicesima", "Bonus", "Entrate extra", "Altre entrate"]),
            ("Spese fisse (ogni mese)", "Totale spese fisse", ["Affitto o ipoteca", "Spese accessorie", "Premio cassa malati", "Telefono e internet", "Trasporti o auto", "Assicurazione economia domestica e RC", "Abbonamenti", "Spesa alimentare", "Altre spese fisse"]),
            ("Spese irregolari", "Totale spese irregolari", ["Imposte", "Franchigia e aliquota percentuale", "Serafe", "Vacanze", "Regali", "Dentista", "Auto: servizio e assicurazione", "Vestiti", "Altro"]),
            ("Risparmio", "Totale risparmio", ["Pilastro 3a", "Fondo di emergenza", "Obiettivo di risparmio"]),
        ],
        "left": "Resto del mese",
        "cumulated": "Resto cumulato",
        "steps": [
            "1. Inserisci il salario netto in ogni mese e la tredicesima nel mese in cui arriva.",
            "2. Annota le spese fisse, uguali ogni mese.",
            "3. Metti imposte, Serafe, vacanze e regali nel mese in cui li paghi.",
            "4. Decidi quanto vuoi risparmiare ogni mese.",
            "5. Guarda «Resto del mese»: se una cifra è rossa, sposta o distribuisci una spesa prima che arrivi il mese.",
        ],
        "pulpe": "La stessa cosa senza Excel, su iPhone e sul web, gratis: pulpe.app/it",
    },
}

MONEY = '#,##0.00;[Red]-#,##0.00'


def build(lang: dict) -> Workbook:
    wb = Workbook()
    ws = wb.active
    ws.title = lang["sheet"]
    first_month, last_month = 2, 13
    year_col, avg_col = 14, 15

    ws["A1"] = lang["title"]
    ws["A1"].font = Font(bold=True, size=16, color=GREEN)
    ws["A2"] = lang["hint"]
    ws["A2"].font = Font(italic=True, color="454744")

    header_row = 4
    for col, label in enumerate(["", *lang["months"], lang["year_total"], lang["per_month"]], start=1):
        cell = ws.cell(row=header_row, column=col, value=label)
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor=GREEN)
        cell.alignment = Alignment(horizontal="center")

    row = header_row + 1
    totals = []
    for name, total_label, items in lang["sections"]:
        ws.cell(row=row, column=1, value=name).font = Font(bold=True, color=GREEN)
        row += 1
        start = row
        for item in items:
            ws.cell(row=row, column=1, value=item)
            for col in range(first_month, last_month + 1):
                ws.cell(row=row, column=col).number_format = MONEY
            row += 1
        end = row - 1
        ws.cell(row=row, column=1, value=total_label).font = Font(bold=True)
        for col in range(first_month, last_month + 1):
            letter = get_column_letter(col)
            cell = ws.cell(row=row, column=col, value=f"=SUM({letter}{start}:{letter}{end})")
            cell.font = Font(bold=True)
            cell.number_format = MONEY
        for r in range(start, row + 1):
            ws.cell(row=r, column=year_col, value=f"=SUM(B{r}:M{r})").number_format = MONEY
            ws.cell(row=r, column=avg_col, value=f"={get_column_letter(year_col)}{r}/12").number_format = MONEY
        for col in range(1, avg_col + 1):
            ws.cell(row=row, column=col).fill = PatternFill("solid", fgColor=MINT)
        totals.append(row)
        row += 2

    income, fixed, irregular, saving = totals
    left_row, cumulated_row = row, row + 1
    ws.cell(row=left_row, column=1, value=lang["left"]).font = Font(bold=True, size=12)
    ws.cell(row=cumulated_row, column=1, value=lang["cumulated"]).font = Font(bold=True)
    for col in range(first_month, avg_col + 1):
        letter = get_column_letter(col)
        left = ws.cell(row=left_row, column=col, value=f"={letter}{income}-{letter}{fixed}-{letter}{irregular}-{letter}{saving}")
        left.font = Font(bold=True, size=12)
        left.number_format = MONEY
    for col in range(first_month, last_month + 1):
        letter = get_column_letter(col)
        formula = f"={letter}{left_row}" if col == first_month else f"={get_column_letter(col - 1)}{cumulated_row}+{letter}{left_row}"
        ws.cell(row=cumulated_row, column=col, value=formula).number_format = MONEY
    ws.conditional_formatting.add(
        f"B{left_row}:{get_column_letter(avg_col)}{cumulated_row}",
        CellIsRule(operator="lessThan", formula=["0"], font=Font(bold=True, color=RED)),
    )

    ws.column_dimensions["A"].width = 38
    for col in range(first_month, avg_col + 1):
        ws.column_dimensions[get_column_letter(col)].width = 12
    ws.freeze_panes = ws.cell(row=header_row + 1, column=first_month)

    guide = wb.create_sheet(lang["guide_sheet"])
    guide["A1"] = lang["title"]
    guide["A1"].font = Font(bold=True, size=14, color=GREEN)
    for index, step in enumerate(lang["steps"], start=3):
        guide.cell(row=index, column=1, value=step)
    guide.cell(row=len(lang["steps"]) + 4, column=1, value=lang["pulpe"]).font = Font(bold=True, color=GREEN)
    guide.column_dimensions["A"].width = 110
    return wb


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for lang in LANGS.values():
        workbook = build(lang)
        workbook.properties.creator = "Pulpe"
        workbook.save(OUT / lang["file"])
        print(OUT / lang["file"])
