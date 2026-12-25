import Foundation
@testable import Pulpe
import Testing

struct TransactionTests {
    // MARK: - Check Status

    @Test func isChecked_whenCheckedAtIsNil_returnsFalse() {
        let transaction = TestDataFactory.createTransaction(isChecked: false)
        let result = transaction.isChecked
        #expect(!result)
    }

    @Test func isChecked_whenCheckedAtHasValue_returnsTrue() {
        let transaction = TestDataFactory.createTransaction(isChecked: true)
        let result = transaction.isChecked
        #expect(result)
    }

    // MARK: - Toggle Behavior

    @Test func toggled_whenUnchecked_setsCheckedAt() {
        let transaction = TestDataFactory.createTransaction(isChecked: false)
        let toggled = transaction.toggled()
        #expect(toggled.isChecked)
        #expect(toggled.checkedAt != nil)
    }

    @Test func toggled_whenChecked_clearsCheckedAt() {
        let transaction = TestDataFactory.createTransaction(isChecked: true)
        let toggled = transaction.toggled()
        #expect(!toggled.isChecked)
        #expect(toggled.checkedAt == nil)
    }

    @Test func toggled_preservesAllOtherFields() {
        let original = Transaction(
            id: "test-tx-id",
            budgetId: "budget-123",
            budgetLineId: "line-456",
            name: "Test Transaction",
            amount: 250,
            kind: .expense,
            transactionDate: Date(),
            category: "Food",
            checkedAt: nil,
            createdAt: Date(),
            updatedAt: Date()
        )
        let toggled = original.toggled()
        #expect(toggled.id == original.id)
        #expect(toggled.budgetId == original.budgetId)
        #expect(toggled.budgetLineId == original.budgetLineId)
        #expect(toggled.name == original.name)
        #expect(toggled.amount == original.amount)
        #expect(toggled.kind == original.kind)
        #expect(toggled.category == original.category)
    }

    @Test func toggled_canBeToggledMultipleTimes() {
        let transaction = TestDataFactory.createTransaction(isChecked: false)
        let toggled1 = transaction.toggled()
        let toggled2 = toggled1.toggled()
        let toggled3 = toggled2.toggled()
        #expect(toggled1.isChecked)
        #expect(!toggled2.isChecked)
        #expect(toggled3.isChecked)
    }

    // MARK: - Allocation Status

    @Test func isAllocated_and_isFree_areMutuallyExclusive() {
        let allocated = TestDataFactory.createTransaction(budgetLineId: "line-123")
        let free = TestDataFactory.createTransaction(budgetLineId: nil)
        #expect(allocated.isAllocated && !allocated.isFree)
        #expect(free.isFree && !free.isAllocated)
    }

    // MARK: - Kind Categorization

    @Test func isOutflow_expenseAndSavingOnly() {
        #expect(TransactionKind.expense.isOutflow)
        #expect(TransactionKind.saving.isOutflow)
        #expect(!TransactionKind.income.isOutflow)
    }

    // MARK: - Amount Formatting

    @Test func amount_handlesCHFFormatting() throws {
        let decimalValue = try #require(Decimal(string: "1234.56"))
        let transaction = TestDataFactory.createTransaction(amount: decimalValue)
        let formatted = transaction.amount.asCHF
        // Swiss locale uses apostrophe as thousands separator (either ' or ')
        let hasThousandsSeparator = formatted.contains("1'234") || formatted.contains("1\u{2019}234")
        #expect(hasThousandsSeparator)
        #expect(formatted.contains("56"))
    }

    // MARK: - Signed Amount (Used for Display)

    @Test func signedAmount_income_returnsPositive() {
        let transaction = TestDataFactory.createTransaction(amount: 1500, kind: .income)
        let result = transaction.signedAmount
        #expect(result == 1500)
        #expect(result > 0)
    }

    @Test func signedAmount_expense_returnsNegative() {
        let transaction = TestDataFactory.createTransaction(amount: 500, kind: .expense)
        let result = transaction.signedAmount
        #expect(result == -500)
        #expect(result < 0)
    }

    @Test func signedAmount_saving_returnsNegative() {
        let transaction = TestDataFactory.createTransaction(amount: 200, kind: .saving)
        let result = transaction.signedAmount
        #expect(result == -200)
        #expect(result < 0)
    }

    @Test func signedAmount_zeroAmount_staysZero() {
        let incomeZero = TestDataFactory.createTransaction(amount: 0, kind: .income)
        let expenseZero = TestDataFactory.createTransaction(amount: 0, kind: .expense)
        #expect(incomeZero.signedAmount == 0)
        #expect(expenseZero.signedAmount == 0)
    }

    // MARK: - Integration with BudgetFormulas

    @Test func transaction_canBeUsedInFormulaCalculations() {
        let transactions = [
            TestDataFactory.createTransaction(id: "1", amount: 100, kind: .income),
            TestDataFactory.createTransaction(id: "2", amount: 50, kind: .expense)
        ]
        let totalIncome = BudgetFormulas.calculateTotalIncome(budgetLines: [], transactions: transactions)
        let totalExpenses = BudgetFormulas.calculateTotalExpenses(budgetLines: [], transactions: transactions)
        #expect(totalIncome == 100)
        #expect(totalExpenses == 50)
    }

    @Test func checkedTransaction_contributesToRealizedMetrics() {
        let transactions = [
            TestDataFactory.createTransaction(id: "1", amount: 100, kind: .income, isChecked: true),
            TestDataFactory.createTransaction(id: "2", amount: 50, kind: .expense, isChecked: false)
        ]
        let realizedIncome = BudgetFormulas.calculateRealizedIncome(budgetLines: [], transactions: transactions)
        let realizedExpenses = BudgetFormulas.calculateRealizedExpenses(budgetLines: [], transactions: transactions)
        #expect(realizedIncome == 100)
        #expect(realizedExpenses == 0)
    }

    // MARK: - Counterpart Asset Link (PUL-396)

    @Test func toggled_preservesAssetId() {
        let transaction = TestDataFactory.createTransaction(
            accountId: "compte-courant",
            assetId: "pilier-3a"
        )
        let toggled = transaction.toggled()
        #expect(toggled.accountId == "compte-courant")
        #expect(toggled.assetId == "pilier-3a")
    }
}

extension TransactionTests {
    @Test func decode_withoutAssetId_defaultsToNil() throws {
        let json = """
        {
            "id": "tx-1",
            "budgetId": "b-1",
            "budgetLineId": null,
            "name": "Courses",
            "amount": 42,
            "kind": "expense",
            "transactionDate": "2026-12-08T10:00:00Z",
            "category": null,
            "checkedAt": null,
            "createdAt": "2026-12-08T10:00:00Z",
            "updatedAt": "2026-12-08T10:00:00Z"
        }
        """
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        let decoded = try decoder.decode(Transaction.self, from: Data(json.utf8))
        #expect(decoded.assetId == nil)
    }

    @Test func decode_withAssetId_preservesValue() throws {
        let json = """
        {
            "id": "tx-1",
            "budgetId": "b-1",
            "budgetLineId": null,
            "name": "Virement 3e pilier",
            "amount": 4500,
            "kind": "saving",
            "transactionDate": "2026-12-08T10:00:00Z",
            "category": null,
            "checkedAt": "2026-12-08T10:00:00Z",
            "createdAt": "2026-12-08T10:00:00Z",
            "updatedAt": "2026-12-08T10:00:00Z",
            "accountId": "compte-courant",
            "assetId": "pilier-3a"
        }
        """
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        let decoded = try decoder.decode(Transaction.self, from: Data(json.utf8))
        #expect(decoded.accountId == "compte-courant")
        #expect(decoded.assetId == "pilier-3a")
    }

    @Test func transactionUpdate_encodesTriStateAssetId() throws {
        let encoder = JSONEncoder()

        let omitted = try JSONSerialization.jsonObject(with: encoder.encode(TransactionUpdate())) as? [String: Any]
        #expect(omitted?["assetId"] == nil)

        var clearedPatch = TransactionUpdate()
        clearedPatch.assetId = .some(nil)
        let cleared = try JSONSerialization.jsonObject(with: encoder.encode(clearedPatch)) as? [String: Any]
        #expect(cleared?["assetId"] is NSNull)

        var setPatch = TransactionUpdate()
        setPatch.assetId = .some("pilier-3a")
        let set = try JSONSerialization.jsonObject(with: encoder.encode(setPatch)) as? [String: Any]
        #expect(set?["assetId"] as? String == "pilier-3a")
    }
}
