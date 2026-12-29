import Foundation

/// Dessin d'un appareil, déduit de son nom avec les mêmes règles que le site (`equipment-icon.tsx`).
public enum EquipmentDrawing: String, CaseIterable, Sendable {
  case oven, range, fryer, griddle, pot, dishwasher, coffee, ice, blast, coldroom, fridge, counter
  case display, chest, compressor, machine

  public enum Temperature: Sendable { case hot, cold }

  /// Du plus précis au plus général : la première règle qui correspond l'emporte.
  private static let rules: [(words: [String], drawing: EquipmentDrawing)] = [
    (["glacon", "glace a", "machine a glace"], .ice),
    (["cellule", "surgel"], .blast),
    (["chambre"], .coldroom),
    (["vitrine"], .display),
    (["coffre", "bahut"], .chest),
    (["groupe", "compresseur", "condenseur"], .compressor),
    (["table", "saladette", "arriere-bar", "desserte", "tour refrig"], .counter),
    (["refriger", "congel", "cave a vin", "frigo", "froid"], .fridge),
    (["lave", "plonge"], .dishwasher),
    (["cafe", "expresso", "espresso", "percolateur", "moulin"], .coffee),
    (["friteuse"], .fryer),
    (["grill", "plancha", "salamandre", "crepiere", "gaufrier", "toaster"], .griddle),
    (["piano", "fourneau", "feux", "plaque", "induction", "wok"], .range),
    (["marmite", "cuiseur", "bain-marie", "sauteuse"], .pot),
    (["four", "micro-onde", "maintien", "etuve"], .oven),
  ]

  public init(name: String) {
    let text = name.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: nil)
    self =
      Self.rules.first { rule in rule.words.contains { text.contains($0) } }?.drawing ?? .machine
  }

  /// Teinte du dessin en thème sombre ; aucune pour un lave-vaisselle ou un appareil inconnu.
  public var temperature: Temperature? {
    switch self {
    case .oven, .range, .fryer, .griddle, .pot, .coffee: .hot
    case .ice, .blast, .coldroom, .fridge, .counter, .display, .chest, .compressor: .cold
    case .dishwasher, .machine: nil
    }
  }
}

extension String {
  /// Première lettre du premier et du dernier mot : « Camille Durand » donne « CD ».
  public var initials: String {
    let words = split(separator: " ")
    let kept = words.count > 1 ? [words.first, words.last] : [words.first]
    return kept.compactMap { $0?.first.map(String.init) }.joined().uppercased()
  }
}
