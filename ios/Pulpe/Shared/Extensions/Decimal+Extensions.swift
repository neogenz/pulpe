import Foundation

extension Decimal {
    /// Format as currency with the currency's display symbol in suffix position —
    /// `1'234.56 CHF` / `1 234,56 €`, `50 CHF` for a round amount (see `asAmount`).
    /// Swiss convention keeps the `CHF` code; EUR uses `€` for naturalness — see
    /// `SupportedCurrency.symbol`.
    func asCurrency(_ currency: SupportedCurrency) -> String {
        "\(asAmount(for: currency)) \(currency.symbol)"
    }

    /// `asCurrency` for an amount set inside a sentence: a non-breaking space keeps the symbol on the
    /// number's line when the sentence wraps.
    func asInlineCurrency(_ currency: SupportedCurrency) -> String {
        "\(asAmount(for: currency))\u{00A0}\(currency.symbol)"
    }

    /// "+60 CHF" / "−60.50 CHF": signed by its own value with a true minus, like the web's `signed()`.
    func asSignedInlineCurrency(_ currency: SupportedCurrency) -> String {
        "\(isNegativeAtCent ? "\u{2212}" : "+")\(absoluteValue.asInlineCurrency(currency))"
    }

    /// "5'000 CHF" / "−15'000.50 CHF": `asCurrency` with a true minus, as the formatter's own sign is a hyphen.
    func asMinusSignedCurrency(_ currency: SupportedCurrency) -> String {
        "\(isNegativeAtCent ? "\u{2212}" : "")\(absoluteValue.asCurrency(currency))"
    }

    /// "5'000" / "−150.70": `asMinusSignedCurrency` without the symbol, for a figure the screen already places.
    func asMinusSignedAmount(for currency: SupportedCurrency) -> String {
        "\(isNegativeAtCent ? "\u{2212}" : "")\(absoluteValue.asAmount(for: currency))"
    }

    /// `asMinusSignedCurrency` for an amount set inside a sentence (see `asInlineCurrency`).
    func asMinusSignedInlineCurrency(_ currency: SupportedCurrency) -> String {
        "\(isNegativeAtCent ? "\u{2212}" : "")\(absoluteValue.asInlineCurrency(currency))"
    }

    /// Format as CHF currency using Swiss locale
    var asCHF: String { asCurrency(.chf) }

    /// Format as amount only (no currency symbol) using the currency's locale, with its cents
    /// only when it has some: `50`, `50.50`, never `50.00` nor `50.5`, totals included.
    /// Decided at the cent, so a residue like `112.229999` reads `112.23` and `50.001` reads `50`.
    /// EUR → `1 234,56`, CHF → `1'234.56` (U+2019 typographic apostrophe — see PUL-125).
    func asAmount(for currency: SupportedCurrency) -> String {
        let cents = rounded(2)
        let formatter = Formatters.amountFormatter(for: currency, wholeNumber: cents.isWholeNumber)
        return formatter.string(from: cents as NSDecimalNumber) ?? "0"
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

    /// Format as signed CHF based on transaction kind — "+1'234.56 CHF" for income, "-1'234 CHF" for expense/saving
    func asSignedCHF(for kind: TransactionKind) -> String {
        signedFormatted(absoluteValue.asCHF, for: kind)
    }

    /// Format as signed CHF — "+1'234.56 CHF" for positive, "-1'234 CHF" for negative, "0 CHF" for zero.
    /// Sign reflects the value's sign — for transaction-kind signing use `asSignedCHF(for:)`.
    var asSignedCHF: String {
        "\(signPrefix)\(asCHF)"
    }

    /// Format as arithmetic-signed currency — sign reflects the value's sign.
    /// For transaction-kind signing, prefer `asSignedCurrency(_:for:)`.
    func asArithmeticSignedCurrency(_ currency: SupportedCurrency) -> String {
        "\(signPrefix)\(asCurrency(currency))"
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

    /// « 42 % » in the app's language, whatever the device region: a Swiss or US region would write « 42% ».
    func asPercentage(maximumFractionDigits: Int = 0, language: SupportedLocale = AppLocale.current) -> String {
        let locale = Locale(identifier: language.rawValue)
        return (self / 100).formatted(.percent.precision(.fractionLength(0...maximumFractionDigits)).locale(locale))
    }
}

extension Decimal {
    /// Signs are decided at the cent, like the figure they prefix: `-0.001` must not read `−0`.
    var isNegativeAtCent: Bool {
        rounded(2) < 0
    }
}

private extension Decimal {
    var signPrefix: String {
        rounded(2) > 0 ? "+" : ""
    }

    /// Nothing moved, so no direction: zero stays unsigned, as `signPrefix` leaves it.
    func signedFormatted(_ base: String, for kind: TransactionKind) -> String {
        guard rounded(2) != 0 else { return base }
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
