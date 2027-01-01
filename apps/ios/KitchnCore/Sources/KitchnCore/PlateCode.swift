import Foundation

/// Lecture d'un code (QR, Data Matrix, code-barres) de plaque signalétique (ADR 0030), sur l'iPhone.
/// Même logique que `apps/web/lib/plate/plate-code.ts` : les deux suivent `plate-codes.json`. Un lien n'est jamais ouvert.
struct PlateCode: Equatable, Sendable {
  var brand: String?
  var model: String?
  var serial: String?
  /// Code sans libellé : rien ne dit ce que c'est, il sert seulement à confirmer ce que lit le modèle.
  var raw: String?

  private enum Field: CaseIterable { case brand, model, serial }

  private static let labels: [Field: Set<String>] = [
    .brand: ["brand", "marque", "manufacturer", "mfr", "marke", "marca", "fabricant"],
    .model: ["model", "modele", "modell", "modello", "modelo", "mod", "modelno", "modelnumber"],
    .serial: [
      "sn", "serial", "serialno", "serialnumber", "serialnr", "serno", "serie", "seriennr",
      "seriennummer", "nserie", "noserie", "ndeserie", "nodeserie", "numerodeserie", "numeroserie",
      "matricola", "matricule",
    ],
  ]
  private static let maximumLength = 100
  private static let separator: Character = "\u{1D}"

  init() {}

  init(_ source: String) {
    let text = source.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !text.isEmpty else { return }
    let start = text.lowercased()
    if start.hasPrefix("http://") || start.hasPrefix("https://") {
      self = Self.link(text)
    } else if let known = Self.parentheses(text) ?? Self.elements(text) ?? Self.labelled(text) {
      self = known
    } else if text.count <= Self.maximumLength {
      raw = text
    }
  }

  /// Libellé réduit à ses lettres : « N° de série » → « ndeserie ».
  private static func field(of label: String) -> Field? {
    let letters = label.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil)
      .lowercased().filter { ("a"..."z").contains($0) }
    return Field.allCases.first { labels[$0]?.contains(letters) == true }
  }

  private mutating func put(_ value: some StringProtocol, in field: Field) {
    let value = value.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !value.isEmpty, value.count <= Self.maximumLength else { return }
    switch field {
    case .brand: brand = brand ?? value
    case .model: model = model ?? value
    case .serial: serial = serial ?? value
    }
  }

  /// Identifiants GS1 utiles : 21 (numéro de série), 240 (référence du fabricant).
  private mutating func put(_ value: some StringProtocol, identifier: some StringProtocol) {
    if identifier == "21" { put(value, in: .serial) }
    if identifier == "240" { put(value, in: .model) }
  }

  /// Clé de contrôle d'un GTIN à 14 chiffres.
  private static func isGTIN(_ value: some StringProtocol) -> Bool {
    let digits = value.compactMap { $0.isASCII ? $0.wholeNumberValue : nil }
    guard digits.count == 14, value.count == 14 else { return false }
    return digits.enumerated().reduce(0) { $0 + $1.element * ($1.offset % 2 == 1 ? 1 : 3) } % 10
      == 0
  }

  /// Lien : chemin GS1 (/01/{gtin}/21/{série}) ou paramètres nommés (?sn=…).
  private static func link(_ text: String) -> PlateCode {
    var code = PlateCode()
    func decoded(_ part: String) -> String { part.removingPercentEncoding ?? part }
    let halves = (text.components(separatedBy: "#").first ?? "").components(separatedBy: "?")
    let parts = (halves.first ?? "").components(separatedBy: "/").map(decoded)
    let start = parts.indices.first {
      $0 > 2 && parts[$0] == "01" && $0 + 1 < parts.count && isGTIN(parts[$0 + 1])
    }
    if let start {
      for index in stride(from: start + 2, to: parts.count - 1, by: 2) {
        code.put(parts[index + 1], identifier: parts[index])
      }
    }
    guard halves.count > 1 else { return code }
    for pair in halves[1].components(separatedBy: "&") {
      let sides = pair.components(separatedBy: "=")
      guard sides.count > 1, let field = field(of: decoded(sides[0])) else { continue }
      code.put(decoded(sides[1].replacing("+", with: " ")), in: field)
    }
    return code
  }

  /// Identifiants écrits entre parenthèses : (01)…(21)…
  private static func parentheses(_ text: String) -> PlateCode? {
    let items = text.matches(of: /\((\d{2,4})\)([^(]*)/)
    guard let first = items.first, first.range.lowerBound == text.startIndex, first.1 == "01",
      isGTIN(first.2.trimmingCharacters(in: .whitespaces))
    else { return nil }
    var code = PlateCode()
    for item in items { code.put(item.2, identifier: item.1) }
    return code
  }

  private static let fixedLengths = [
    "11": 6, "12": 6, "13": 6, "15": 6, "16": 6, "17": 6, "20": 2,
  ]

  /// Identifiants à la suite : 01{gtin} puis les autres, séparés par le caractère GS. `nil` si tout ne se lit pas.
  private static func elements(_ text: String) -> PlateCode? {
    var rest = text.first == separator ? text.dropFirst() : text[...]
    guard rest.hasPrefix("01"), isGTIN(rest.dropFirst(2).prefix(14)) else { return nil }
    rest = rest.dropFirst(16)
    var code = PlateCode()
    while !rest.isEmpty {
      if rest.first == separator {
        rest = rest.dropFirst()
        continue
      }
      let identifier =
        ["240", "241", "250"].first { rest.hasPrefix($0) } ?? String(rest.prefix(2))
      let fixed = fixedLengths[identifier]
      guard fixed != nil || ["10", "21", "240", "241", "250"].contains(identifier) else {
        return nil
      }
      rest = rest.dropFirst(identifier.count)
      let value = rest.prefix(fixed ?? rest.prefix { $0 != separator }.count)
      guard !value.isEmpty, value.count == fixed ?? value.count else { return nil }
      code.put(value, identifier: identifier)
      rest = rest.dropFirst(value.count)
    }
    return code
  }

  /// Texte libellé : « S/N : … », une information par ligne ou séparées par ; | ,
  private static func labelled(_ text: String) -> PlateCode? {
    var code = PlateCode()
    var isLabelled = false
    let segments = text.filter { !#""{}"#.contains($0) }
      .split { $0.isNewline || "\t;|,".contains($0) }
    for segment in segments {
      if segment.contains(where: { ":=".contains($0) }) { isLabelled = true }
      let sides: (label: Substring, value: Substring)
      if let match = segment.wholeMatch(of: /\s*([^:=]{1,25})[:=](.*)/) {
        sides = (match.1, match.2)
      } else if let match = segment.wholeMatch(of: /\s*(\S{2,10})\s+(\S+)\s*/) {
        sides = (match.1, match.2)
      } else {
        continue
      }
      guard let field = field(of: String(sides.label)) else { continue }
      isLabelled = true
      code.put(sides.value, in: field)
    }
    return isLabelled ? code : nil
  }

  // MARK: Confirmation

  /// Lettres et chiffres qu'une lecture d'image confond.
  private static let lookalikes: [Character: Character] = [
    "O": "0", "Q": "0", "D": "0", "I": "1", "L": "1", "Z": "2", "S": "5", "G": "6", "B": "8",
  ]

  private static func shape(_ value: String) -> String {
    String(
      value.uppercased().filter { !$0.isWhitespace && !"./-".contains($0) }
        .map { lookalikes[$0] ?? $0 })
  }

  /// Valeur lue sur l'image, corrigée par un code sans libellé qui dit la même chose (« 0 » pris pour « O »).
  static func confirm(_ value: String, with codes: [PlateCode]) -> String {
    codes.compactMap(\.raw).first { shape($0) == shape(value) } ?? value
  }
}
