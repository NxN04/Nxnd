"""A simple personal wealth checkup calculator."""

import math


def calculate_checkup(
	cash,
	investments,
	property_value,
	other_assets,
	debts,
	monthly_income,
	monthly_expenses,
	monthly_savings,
):
	"""Calculate net worth and a few basic financial health indicators."""
	amounts = {
		"Cash": cash,
		"Investments": investments,
		"Property value": property_value,
		"Other assets": other_assets,
		"Debts": debts,
		"Monthly income": monthly_income,
		"Monthly expenses": monthly_expenses,
		"Monthly savings": monthly_savings,
	}
	for label, amount in amounts.items():
		if not math.isfinite(amount) or amount < 0:
			raise ValueError(f"{label} must be a finite, non-negative amount.")

	assets = cash + investments + property_value + other_assets
	return {
		"total_assets": assets,
		"net_worth": assets - debts,
		"savings_rate": monthly_savings / monthly_income * 100 if monthly_income else 0,
		"emergency_months": cash / monthly_expenses if monthly_expenses else 0,
		"debt_to_assets": debts / assets * 100 if assets else 0,
	}


def ask_amount(prompt):
	"""Prompt until the user enters a valid, non-negative amount."""
	while True:
		try:
			amount = float(input(prompt).replace("$", "").replace(",", "").strip())
			if math.isfinite(amount) and amount >= 0:
				return amount
			print("Enter a finite amount that is zero or positive.")
		except ValueError:
			print("Enter a valid number.")


def main():
	print("Personal Wealth Checkup (amounts in dollars)\n")
	data = {
		"cash": ask_amount("Cash and savings: $"),
		"investments": ask_amount("Investments and retirement accounts: $"),
		"property_value": ask_amount("Property value: $"),
		"other_assets": ask_amount("Other assets: $"),
		"debts": ask_amount("Total debts: $"),
		"monthly_income": ask_amount("Monthly take-home income: $"),
		"monthly_expenses": ask_amount("Monthly expenses: $"),
		"monthly_savings": ask_amount("Monthly savings: $"),
	}
	result = calculate_checkup(**data)

	print("\n--- Checkup results ---")
	print(f"Total assets:       ${result['total_assets']:,.2f}")
	print(f"Estimated net worth:${result['net_worth']:,.2f}")
	print(f"Savings rate:        {result['savings_rate']:.1f}%")
	print(f"Emergency fund:      {result['emergency_months']:.1f} months of expenses")
	print(f"Debt-to-assets:      {result['debt_to_assets']:.1f}%")

	if result["emergency_months"] < 3:
		print("Emergency fund note: Consider building toward 3–6 months of expenses.")
	elif result["emergency_months"] < 6:
		print("Emergency fund note: A good start; consider building toward 6 months.")
	else:
		print("Emergency fund note: You have at least 6 months of expenses saved.")
	print("\nEducational estimate only; not financial advice.")


if __name__ == "__main__":
	main()

