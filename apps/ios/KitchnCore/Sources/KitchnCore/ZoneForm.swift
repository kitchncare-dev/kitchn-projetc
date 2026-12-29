import Foundation
import Observation

/// Zone enregistrée (extrait de `TechnicianCoverageDto`).
struct Zone: Decodable, Equatable, Sendable {
  struct Area: Decodable, Equatable, Sendable {
    let street: String
    let complement: String?
    let postalCode: String
    let city: String
    let radius: Int
    let departments: [String]

    enum CodingKeys: String, CodingKey {
      case city
      case street = "address_line1"
      case complement = "address_line2"
      case postalCode = "postal_code"
      case radius = "radius_km"
      case departments = "department_codes"
    }
  }

  let area: Area?
  let allowedActions: [String]

  enum CodingKeys: String, CodingKey {
    case area = "service_area"
    case allowedActions = "allowed_actions"
  }
}

/// `SetServiceAreaDto`
struct ZoneInput: Encodable, Equatable, Sendable {
  let street: String
  let complement: String?
  let postalCode: String
  let city: String
  let radius: Int
  let departments: [String]

  enum CodingKeys: String, CodingKey {
    case city
    case street = "address_line1"
    case complement = "address_line2"
    case postalCode = "postal_code"
    case radius = "radius_km"
    case departments = "department_codes"
  }
}

/// Adresse proposée pendant la saisie (`AddressSuggestionDto`).
public struct AddressSuggestion: Decodable, Equatable, Identifiable, Sendable {
  public let label: String
  let street: String
  let postalCode: String
  let city: String
  public var id: String { label }

  enum CodingKeys: String, CodingKey {
    case label, city
    case street = "address_line1"
    case postalCode = "postal_code"
  }
}

/// Zone d'intervention : adresse de départ, rayon, départements couverts en entier.
@MainActor
@Observable
public final class ZoneForm {
  public enum State: Equatable, Sendable {
    case loading
    case loaded
    case failed(message: String)
  }

  public enum Field: Hashable, Sendable { case street, postalCode, city, departments }

  /// Limites de l'API, en kilomètres
  public static let radii = 1...200

  public private(set) var state = State.loading
  public var street = ""
  /// Adresses proposées pour la rue écrite
  public private(set) var suggestions: [AddressSuggestion] = []
  public var complement = ""
  public var postalCode = ""
  public var city = ""
  public var radius = 30
  /// « 69, 2A »
  public var departments = ""
  public private(set) var canEdit = false
  public private(set) var isSaving = false
  public private(set) var isSaved = false
  public private(set) var error: String?
  /// Les erreurs de saisie ne s'affichent qu'après un premier essai
  private var hasTried = false
  private var saved: ZoneInput?
  /// Rue enregistrée ou choisie dans les propositions : rien à proposer tant qu'elle ne change pas
  private var knownStreet = ""
  private let session: AppSession

  public init(session: AppSession) { self.session = session }

  private var input: ZoneInput {
    func trimmed(_ text: String) -> String { text.trimmingCharacters(in: .whitespacesAndNewlines) }
    let complement = trimmed(complement)
    let codes = departments.uppercased().split { !$0.isLetter && !$0.isNumber }
      .map { $0.count == 1 ? "0\($0)" : String($0) }
    return ZoneInput(
      street: trimmed(street), complement: complement.isEmpty ? nil : complement,
      postalCode: trimmed(postalCode), city: trimmed(city), radius: radius,
      departments: Set(codes).sorted())
  }

  public var hasChanges: Bool { saved != input }

  private var problems: [Field: String] {
    let input = input
    var problems: [Field: String] = [:]
    if input.street.isEmpty { problems[.street] = "Indiquez le numéro et la rue." }
    if input.postalCode.wholeMatch(of: /[0-9]{5}/) == nil {
      problems[.postalCode] = "Le code postal compte 5 chiffres."
    }
    if input.city.isEmpty { problems[.city] = "Indiquez la ville." }
    if let unknown = input.departments.first(where: { !Self.isDepartment($0) }) {
      problems[.departments] = "« \(unknown) » n'est pas un département de métropole."
    }
    return problems
  }

  public var errors: [Field: String] { hasTried ? problems : [:] }

  private static func isDepartment(_ code: String) -> Bool {
    if code == "2A" || code == "2B" { return true }
    guard code.count == 2, let number = Int(code) else { return false }
    return (1...95).contains(number) && number != 20
  }

  public func refresh() async {
    if case .failed = state { state = .loading }
    do throws(APIError) {
      let zone = try await session.api.zone()
      canEdit = zone.allowedActions.contains("update")
      // Une saisie en cours a le dernier mot
      if state != .loaded || !hasChanges { show(zone) }
      state = .loaded
    } catch {
      guard !Task.isCancelled else { return }
      if error == .sessionEnded { return session.end() }
      if state == .loaded {
        self.error = error.message
      } else {
        state = .failed(message: error.message)
      }
    }
  }

  private func show(_ zone: Zone) {
    guard let area = zone.area else { return }
    street = area.street
    knownStreet = area.street
    suggestions = []
    complement = area.complement ?? ""
    postalCode = area.postalCode
    city = area.city
    radius = area.radius
    departments = area.departments.joined(separator: ", ")
    saved = input
  }

  /// À appeler quand la rue change ; sans réponse, l'adresse s'écrit en entier.
  public func suggestAddresses() async {
    let text = street.trimmingCharacters(in: .whitespacesAndNewlines)
    guard text.count >= 3, street != knownStreet else {
      suggestions = []
      return
    }
    let found = try? await session.api.addresses(matching: text)
    guard !Task.isCancelled, street != knownStreet else { return }
    suggestions = found ?? []
  }

  public func choose(_ suggestion: AddressSuggestion) {
    knownStreet = suggestion.street
    street = suggestion.street
    postalCode = suggestion.postalCode
    city = suggestion.city
    suggestions = []
  }

  public func save() async {
    guard !isSaving else { return }
    hasTried = true
    isSaved = false
    error = nil
    guard problems.isEmpty else { return }
    isSaving = true
    defer { isSaving = false }
    do throws(APIError) {
      show(try await session.api.save(zone: input))
      hasTried = false
      isSaved = true
    } catch {
      if error == .sessionEnded { session.end() } else { self.error = error.message }
    }
  }
}
