import Foundation
import Observation

/// Devis du technicien : lignes, créneaux et message. Les totaux sont calculés par l'API et montrés après l'envoi.
@MainActor
@Observable
public final class QuoteForm {
  public enum Mode: Equatable, Sendable {
    case first
    /// Devis rouvert par le client : mêmes lignes au départ, nouveaux créneaux
    case revision
    /// Le client planifie : seulement des créneaux, le prix ne change pas
    case slots
  }

  public enum Kind: String, Codable, CaseIterable, Sendable {
    case part = "PART"
    case labor = "LABOR"
    case other = "OTHER"

    public var label: String {
      switch self {
      case .part: "Pièce"
      case .labor: "Main-d'œuvre"
      case .other: "Autre"
      }
    }
  }

  public struct Line: Codable, Equatable, Identifiable, Sendable {
    public private(set) var id = UUID()
    public var kind: Kind
    public var label = ""
    public var quantity = "1"
    /// Prix unitaire hors taxes, en euros, tel que saisi
    public var price = ""
    /// En points de base : 2000 pour 20 %
    public var vat = 2000
  }

  public struct Slot: Equatable, Identifiable, Sendable {
    public let id = UUID()
    public var proposal: SlotProposal
  }

  public enum Field: Hashable, Sendable {
    case label(UUID)
    case quantity(UUID)
    case price(UUID)
    case lines, slots
  }

  struct Draft: Codable, Equatable {
    struct Slot: Codable, Equatable {
      let start: Date
      let duration: Int
    }

    var lines: [Line]
    var slots: [Slot]
    var isImmediate: Bool
    var note: String
  }

  public static let maximumLines = 30
  public static let maximumSlots = 5
  public static let maximumNoteLength = 2000
  public static let vatRates = [2000, 1000, 550, 0]

  public let mode: Mode
  public var lines: [Line] { didSet { save() } }
  public var slots: [Slot] { didSet { save() } }
  /// Réparation possible tout de suite ; les créneaux seront proposés plus tard si le client préfère planifier
  public var isImmediate: Bool { didSet { save() } }
  public var note: String { didSet { save() } }
  public private(set) var isSending = false
  public private(set) var isSent = false
  public private(set) var error: String?
  /// Les champs ne sont signalés qu'après un premier essai, puis suivent la correction
  private var hasTried = false

  private let session: AppSession
  private let missionID: String
  private let now: Date
  private var key: String { "quote-\(missionID)" }

  public init(session: AppSession, missionID: String, quote: Quote? = nil, now: Date = .now) {
    self.session = session
    self.missionID = missionID
    self.now = now
    mode =
      switch quote {
      case nil: .first
      case let quote? where quote.allows(.revise): .revision
      default: .slots
      }
    let first = [Slot(proposal: SlotProposal(now: now, duration: 4))]
    let draft: Draft? = mode == .first ? session.drafts.read("quote-\(missionID)") : nil
    if let draft {
      lines = draft.lines
      // Un créneau passé entre-temps n'est plus proposable
      let kept = draft.slots.compactMap { slot -> Slot? in
        var proposal = SlotProposal(now: now, duration: slot.duration)
        guard proposal.range.contains(slot.start) else { return nil }
        proposal.start = slot.start
        return Slot(proposal: proposal)
      }
      slots = kept.isEmpty ? first : kept
      isImmediate = draft.isImmediate
      note = draft.note
    } else {
      lines = quote?.editableLines ?? [Line(kind: .labor, label: "Main-d'œuvre")]
      slots = first
      isImmediate = mode == .first
      note = ""
    }
  }

  // MARK: Saisie

  public var showsSlots: Bool { mode != .first || !isImmediate }
  public var canAddLine: Bool { lines.count < Self.maximumLines }
  public var canAddSlot: Bool { slots.count < Self.maximumSlots }

  public func addLine(_ kind: Kind) {
    if canAddLine { lines.append(Line(kind: kind)) }
  }

  public func removeLine(_ id: UUID) { lines.removeAll { $0.id == id } }

  /// Le lendemain du précédent, à la même heure.
  public func addSlot() {
    guard canAddSlot else { return }
    var proposal = SlotProposal(now: now, duration: slots.last?.proposal.duration ?? 4)
    if let last = slots.last {
      proposal.start = min(
        last.proposal.start.addingTimeInterval(24 * 3600), proposal.range.upperBound)
    }
    slots.append(Slot(proposal: proposal))
  }

  public func removeSlot(_ id: UUID) { slots.removeAll { $0.id == id } }

  public static func vatLabel(_ rate: Int) -> String {
    "\((Decimal(rate) / 100).formatted(.number.locale(Locale(identifier: "fr_FR")))) %"
  }

  private func save() {
    guard mode == .first, !isSent else { return }
    let slots = slots.map { Draft.Slot(start: $0.proposal.start, duration: $0.proposal.duration) }
    session.drafts.write(
      Draft(lines: lines, slots: slots, isImmediate: isImmediate, note: note), key)
  }

  // MARK: Contrôle et envoi

  public var errors: [Field: String] { hasTried ? problems : [:] }

  private var problems: [Field: String] {
    var found: [Field: String] = [:]
    if mode != .slots {
      if lines.isEmpty { found[.lines] = "Ajoutez au moins une ligne." }
      for line in lines {
        if Self.trimmed(line.label).isEmpty { found[.label(line.id)] = "Indiquez le libellé." }
        if !(1...999_900).contains(Self.hundredths(line.quantity) ?? 0) {
          found[.quantity(line.id)] = "Quantité de 0,01 à 9 999."
        }
        if !(0...10_000_000).contains(Self.hundredths(line.price) ?? -1) {
          found[.price(line.id)] = "Prix en euros, par exemple 45,50."
        }
      }
    }
    if showsSlots, slots.isEmpty { found[.slots] = "Proposez au moins un créneau." }
    return found
  }

  public func send() async {
    guard !isSending, !isSent else { return }
    hasTried = true
    guard problems.isEmpty else {
      error = "Vérifiez les champs signalés."
      return
    }
    isSending = true
    error = nil
    defer { isSending = false }
    let periods = showsSlots ? slots.map(\.proposal.period) : []
    do throws(APIError) {
      switch mode {
      case .first, .revision:
        try await session.api.send(
          quote: input(slots: periods), missionID: missionID, revising: mode == .revision)
      case .slots: try await session.api.propose(slots: periods, missionID: missionID)
      }
      isSent = true
      if mode == .first { session.drafts.remove(key) }
    } catch {
      if error == .sessionEnded { session.end() } else { self.error = error.message }
    }
  }

  private func input(slots: [Period]) -> QuoteInput {
    let note = Self.trimmed(note)
    return QuoteInput(
      lines: lines.map {
        QuoteInput.Line(
          kind: $0.kind.rawValue, label: String(Self.trimmed($0.label).prefix(200)),
          quantity: Decimal(Self.hundredths($0.quantity) ?? 0) / 100,
          unitPriceCents: Self.hundredths($0.price) ?? 0, vat: $0.vat)
      },
      slots: slots, isImmediate: mode == .first && isImmediate,
      note: note.isEmpty ? nil : String(note.prefix(Self.maximumNoteLength)))
  }

  private static func trimmed(_ text: String) -> String {
    text.trimmingCharacters(in: .whitespacesAndNewlines)
  }

  /// « 1 045,5 » → 104550 ; `nil` si illisible ou avec plus de deux décimales.
  static func hundredths(_ text: String) -> Int? {
    let text = String(text.filter { !$0.isWhitespace && $0 != "€" }.map { $0 == "," ? "." : $0 })
    let parts = text.split(separator: ".", omittingEmptySubsequences: false)
    guard (1...2).contains(parts.count), (1...9).contains(parts[0].count),
      parts.allSatisfy({ $0.allSatisfy { $0.isASCII && $0.isNumber } }), let whole = Int(parts[0])
    else { return nil }
    guard parts.count == 2 else { return whole * 100 }
    guard (1...2).contains(parts[1].count), let fraction = Int(parts[1]) else { return nil }
    return whole * 100 + (parts[1].count == 1 ? fraction * 10 : fraction)
  }
}

/// Corps de `POST …/quote` (`CreateQuoteDto`).
struct QuoteInput: Encodable, Sendable {
  struct Line: Encodable, Sendable {
    let kind: String
    let label: String
    let quantity: Decimal
    let unitPriceCents: Int
    let vat: Int

    enum CodingKeys: String, CodingKey {
      case kind, label, quantity
      case unitPriceCents = "unit_price_cents"
      case vat = "vat_rate_bp"
    }
  }

  let lines: [Line]
  let slots: [Period]
  let isImmediate: Bool
  let note: String?

  enum CodingKeys: String, CodingKey {
    case lines, slots, note
    case isImmediate = "immediate_available"
  }
}
