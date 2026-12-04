import Foundation

extension Decimal {
    /// Format as currency with the currency's display symbol in suffix position —
    /// `1'234.56 CHF` / `1 234,56 €`. Uses the currency's locale for number
    /// formatting (separators, decimals). Swiss convention keeps the `CHF` code;
    /// EUR uses `€` for naturalness — see `SupportedCurrency.symbol`.
    func asCurrency(_ currency: SupportedCurrency) -> String {
        "\(asAmount(for: currency)) \(currency.symbol)"
    }

    /// `asCurrency` for an amount set inside a sentence: a non-breaking space keeps the symbol on the
    /// number's line when the sentence wraps.
    func asInlineCurrency(_ currency: SupportedCurrency) -> String {
        "\(asAmount(for: currency))\u{00A0}\(currency.symbol)"
    }

    /// "+60.00 CHF" / "−60.00 CHF": signed by its own value with a true minus, like the web's `signed()`.
    func asSignedInlineCurrency(_ currency: SupportedCurrency) -> String {
        "\(self < 0 ? "\u{2212}" : "+")\(absoluteValue.asInlineCurrency(currency))"
    }

    /// "5'000.00 CHF" / "−15'000.00 CHF": `asCurrency` with a true minus, as the formatter's own sign is a hyphen.
    func asMinusSignedCurrency(_ currency: SupportedCurrency) -> String {
        "\(self < 0 ? "\u{2212}" : "")\(absoluteValue.asCurrency(currency))"
    }

    /// `asMinusSignedCurrency` for an amount set inside a sentence (see `asInlineCurrency`).
    func asMinusSignedInlineCurrency(_ currency: SupportedCurrency) -> String {
        "\(self < 0 ? "\u{2212}" : "")\(absoluteValue.asInlineCurrency(currency))"
    }

    /// Format as CHF currency using Swiss locale
    var asCHF: String { asCurrency(.chf) }

    /// Format as amount only (no currency symbol) using the currency's locale.
    /// EUR → `1 234,56`, CHF → `1'234.56` (U+2019 typographic apostrophe — see PUL-125).
    func asAmount(for currency: SupportedCurrency) -> String {
        let formatter = Formatters.amountFormatter(for: currency)
        return formatter.string(from: self as NSDecimalNumber) ?? "0.00"
    }

    /// Format as signed amount (no currency symbol) using the currency's locale.
    func asSignedAmount(for kind: TransactionKind, in currency: SupportedCurrency) -> String {
        signedFormatted(absoluteValue.asAmount(for: currency), for: kind)
    }

    /// Format as signed currency based on transaction kind — "+1'234.56 CHF" for income,
    /// "-1 234,56 €" for expense/saving, locale-aware.
    func asSignedCurrency(_ currency: SupportedCurrency, for kind: TransactionKind) -> String {
        signedFormatted(absoluteValue.asCurrency(currency), for: kind)
    }

    /// Format as signed CHF based on transaction kind — "+1'234.56 CHF" for income, "-1'234.56 CHF" for expense/saving
    func asSignedCHF(for kind: TransactionKind) -> String {
        signedFormatted(absoluteValue.asCHF, for: kind)
    }

    /// Format as signed compact CHF based on transaction kind — "+1'235 CHF" for income, "-1'235 CHF" for expense/saving
    func asSignedCompactCHF(for kind: TransactionKind) -> String {
        signedFormatted(absoluteValue.asCompactCHF, for: kind)
    }

    /// Format as signed compact currency based on transaction kind — "+1'235 CHF" for income, "-1 235 €" for expense/saving
    func asSignedCompactCurrency(_ currency: SupportedCurrency, for kind: TransactionKind) -> String {
        signedFormatted(absoluteValue.asCompactCurrency(currency), for: kind)
    }

    /// Format as compact amount only (no currency code, rounded to whole number) using the currency's locale.
    /// EUR → `1 235`, CHF → `1'235` (U+2019 typographic apostrophe — see PUL-125).
    func asCompactAmount(for currency: SupportedCurrency) -> String {
        let formatter = Formatters.amountFormatter(for: currency, wholeNumber: true)
        return formatter.string(from: self as NSDecimalNumber) ?? "0"
    }

    /// Format as compact currency (rounded to whole number) using the currency's locale.
    /// EUR → `1 235 €`, CHF → `1'235 CHF`.
    func asCompactCurrency(_ currency: SupportedCurrency) -> String {
        "\(asCompactAmount(for: currency)) \(currency.symbol)"
    }

    /// Format as compact CHF (always rounded to whole number) — "1'235 CHF" (suffix position)
    var asCompactCHF: String {
        asCompactCurrency(.chf)
    }

    /// Format as amount only (no currency symbol), 0 or 2 decimals — none on a round
    /// value, both once it carries cents, never the single one `1'960.5` would show.
    /// EUR → `1 235` / `1 235,50`, CHF → `1'235` / `1'235.50`. Mirrors the webapp's
    /// adaptive `'1.0-2'`.
    func asAdaptiveAmount(for currency: SupportedCurrency) -> String {
        rounded(2) == rounded(0) ? asCompactAmount(for: currency) : asAmount(for: currency)
    }

    /// Format as currency with 0 or 2 decimals (see `asAdaptiveAmount`) — the
    /// display analog of an amount the user could re-type, e.g. a withdrawable
    /// balance: round without noise, exact when it isn't round.
    /// EUR → `1 235 €` / `1 235,15 €`, CHF → `1'235 CHF` / `1'235.15 CHF`.
    func asAdaptiveCurrency(_ currency: SupportedCurrency) -> String {
        "\(asAdaptiveAmount(for: currency)) \(currency.symbol)"
    }

    /// Format as signed CHF — "+1'234.56 CHF" for positive, "-1'234.56 CHF" for negative, "0.00 CHF" for zero.
    /// Sign reflects the value's sign — for transaction-kind signing use `asSignedCHF(for:)`.
    var asSignedCHF: String {
        "\(signPrefix)\(asCHF)"
    }

    /// Format as signed compact amount only using the currency's locale.
    func asSignedCompactAmount(for currency: SupportedCurrency) -> String {
        "\(signPrefix)\(asCompactAmount(for: currency))"
    }

    /// Format as signed compact CHF — "+1'235 CHF" for positive, "-1'235 CHF" for negative, "0 CHF" for zero
    var asSignedCompactCHF: String {
        "\(signPrefix)\(asCompactCHF)"
    }

    /// Format as arithmetic-signed compact currency — sign reflects the value's sign.
    /// For transaction-kind signing, prefer `asSignedCompactCurrency(_:for:)`.
    func asArithmeticSignedCompactCurrency(_ currency: SupportedCurrency) -> String {
        "\(signPrefix)\(asCompactCurrency(currency))"
    }

    /// Check if the decimal is a whole number
    var isWholeNumber: Bool {
        self == self.rounded(0, .plain)
    }

    /// Round to specified decimal places
    func rounded(_ scale: Int, _ mode: NSDecimalNumber.RoundingMode = .plain) -> Decimal {
        var result = Decimal()
        var mutableSelf = self
        NSDecimalRound(&result, &mutableSelf, scale, mode)
        return result
    }

    /// Absolute value
    var absoluteValue: Decimal {
        self < 0 ? -self : self
    }

    /// Format as percentage
    func asPercentage(maximumFractionDigits: Int = 0) -> String {
        (self / 100).formatted(.percent.precision(.fractionLength(0...maximumFractionDigits)))
    }
}

private extension Decimal {
    var signPrefix: String {
        self > 0 ? "+" : ""
    }

    /// Nothing moved, so no direction: zero stays unsigned, as `signPrefix` leaves it.
    func signedFormatted(_ base: String, for kind: TransactionKind) -> String {
        guard self != 0 else { return base }
        return switch kind {
        case .income: "+\(base)"
        case .expense, .saving: "-\(base)"
        }
    }
}

// MARK: - Amount Parsing

extension String {
    /// Parses user-typed amount text into a Decimal value.
    /// Supports comma as decimal separator and limits to 2 fractional digits.
    /// Returns the parsed Decimal, or nil for empty/invalid input.
    var parsedAsAmount: Decimal? {
        let cleaned = self
            .replacingOccurrences(of: ",", with: ".")
            .filter { $0.isNumber || $0 == "." }

        let components = cleaned.split(separator: ".")
        let sanitized: String
        if components.count > 1 {
            let fractional = String(components.dropFirst().joined().prefix(2))
            sanitized = "\(components[0]).\(fractional)"
        } else {
            sanitized = cleaned
        }

        return Decimal(string: sanitized)
    }
}

// MARK: - Optional Decimal Helpers

extension Optional where Wrapped == Decimal {
    /// Safely get value or zero
    var orZero: Decimal {
        self ?? .zero
    }

    /// Format as CHF, or return fallback if nil
    func asCHF(fallback: String = "-") -> String {
        self?.asCHF ?? fallback
    }
}
