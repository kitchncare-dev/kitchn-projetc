import Foundation
import Observation

/// Compte rendu d'une intervention démarrée : enregistré autant de fois que voulu, puis figé à la fin.
@MainActor
@Observable
public final class InterventionForm {
  public struct Part: Codable, Equatable, Identifiable, Sendable {
    public private(set) var id = UUID()
    public var label = ""
    public var reference = ""
    public var quantity = "1"

    fileprivate var isEmpty: Bool { trimmed(label).isEmpty && trimmed(reference).isEmpty }
  }

  public enum Field: Hashable, Sendable {
    case workDone, isBackInService
    case label(UUID)
    case quantity(UUID)
  }

  public enum Outcome: Equatable, Sendable { case saved, completed }

  struct Draft: Codable, Equatable {
    var workDone: String
    var isBackInService: Bool?
    var remark: String
    var parts: [Part]
  }

  public static let maximumParts = 30
  private static let maximumWorkLength = 4000
  private static let maximumRemarkLength = 1000

  public var workDone: String { didSet { save() } }
  public var isBackInService: Bool? { didSet { save() } }
  public var remark: String { didSet { save() } }
  /// Au départ, les pièces du devis
  public var parts: [Part] { didSet { save() } }
  public private(set) var isSending = false
  public private(set) var outcome: Outcome?
  public private(set) var error: String?
  /// Les champs ne sont signalés qu'après un premier essai, puis suivent la correction
  private var hasTried = false

  private let session: AppSession
  private let missionID: String
  /// La même d'un essai à l'autre : la fin n'est jamais déclarée deux fois
  private let completionKey = UUID().uuidString
  private var key: String { "intervention-\(missionID)" }

  public init(session: AppSession, missionID: String, report: InterventionReport) {
    self.session = session
    self.missionID = missionID
    let draft: Draft? = session.drafts.read("intervention-\(missionID)")
    workDone = draft?.workDone ?? report.workDone ?? ""
    isBackInService = draft.map(\.isBackInService) ?? report.isBackInService
    remark = draft?.remark ?? report.remark ?? ""
    parts =
      draft?.parts
      ?? report.parts.map {
        Part(
          label: $0.label, reference: $0.reference ?? "",
          quantity: $0.quantity.formatted(
            .number.grouping(.never).locale(Locale(identifier: "fr_FR"))))
      }
  }

  public var canAddPart: Bool { parts.count < Self.maximumParts }
  public func addPart() { if canAddPart { parts.append(Part()) } }
  public func removePart(_ id: UUID) { parts.removeAll { $0.id == id } }

  private func save() {
    guard outcome == nil else { return }
    session.drafts.write(
      Draft(
        workDone: workDone, isBackInService: isBackInService, remark: remark, parts: parts), key)
  }

  // MARK: Contrôle et envoi

  public var errors: [Field: String] { hasTried ? problems : [:] }

  private var problems: [Field: String] {
    var found: [Field: String] = [:]
    if trimmed(workDone).isEmpty { found[.workDone] = "Décrivez les travaux faits." }
    if isBackInService == nil {
      found[.isBackInService] = "Indiquez si l'équipement fonctionne."
    }
    for part in parts where !part.isEmpty {
      if trimmed(part.label).isEmpty { found[.label(part.id)] = "Nommez la pièce." }
      if !(1...999_900).contains(QuoteForm.hundredths(part.quantity) ?? 0) {
        found[.quantity(part.id)] = "Quantité de 0,01 à 9 999."
      }
    }
    return found
  }

  /// À faire avant de demander la confirmation de la fin.
  public func check() -> Bool {
    hasTried = true
    error = problems.isEmpty ? nil : "Vérifiez les champs signalés."
    return problems.isEmpty
  }

  /// `completing` : enregistre, puis déclare la fin. La demande est alors clôturée.
  public func send(completing: Bool) async {
    guard !isSending, outcome == nil, check(), let isBackInService else { return }
    isSending = true
    defer { isSending = false }
    let remark = trimmed(remark)
    let input = InterventionInput(
      workDone: String(trimmed(workDone).prefix(Self.maximumWorkLength)),
      isBackInService: isBackInService,
      remark: remark.isEmpty ? nil : String(remark.prefix(Self.maximumRemarkLength)),
      parts: parts.filter { !$0.isEmpty }.map {
        let reference = trimmed($0.reference)
        return InterventionInput.Part(
          label: String(trimmed($0.label).prefix(200)),
          reference: reference.isEmpty ? nil : String(reference.prefix(100)),
          quantity: Decimal(QuoteForm.hundredths($0.quantity) ?? 0) / 100)
      })
    do throws(APIError) {
      try await session.api.save(intervention: input, missionID: missionID)
      if completing {
        try await session.api.completeIntervention(missionID: missionID, key: completionKey)
      }
      outcome = completing ? .completed : .saved
      session.drafts.remove(key)
    } catch {
      if error == .sessionEnded { session.end() } else { self.error = error.message }
    }
  }
}

private func trimmed(_ text: String) -> String {
  text.trimmingCharacters(in: .whitespacesAndNewlines)
}

/// Corps de `PUT …/intervention/report` (`SaveInterventionReportDto`).
struct InterventionInput: Encodable, Sendable {
  struct Part: Encodable, Sendable {
    let label: String
    let reference: String?
    let quantity: Decimal
  }

  let workDone: String
  let isBackInService: Bool
  let remark: String?
  let parts: [Part]

  enum CodingKeys: String, CodingKey {
    case remark
    case workDone = "work_done"
    case isBackInService = "back_in_service"
    case parts = "replaced_parts"
  }
}
