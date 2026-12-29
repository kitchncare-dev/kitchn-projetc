import Foundation
import Observation

/// Panne, réparation ou entretien d'un équipement (`HistoryEntryDto`).
public struct HistoryEntry: Decodable, Equatable, Identifiable, Sendable {
  public enum Kind: String, CaseIterable, Sendable {
    case breakdown = "BREAKDOWN"
    case repair = "REPAIR"
    case maintenance = "MAINTENANCE"
    case part = "PART_REPLACEMENT"
    case other = "OTHER"

    public var label: String {
      switch self {
      case .breakdown: "Panne"
      case .repair: "Réparation"
      case .maintenance: "Entretien"
      case .part: "Pièce remplacée"
      case .other: "Autre"
      }
    }
  }

  public let id: String
  let source: String
  let kindCode: String
  let occurredOn: String?
  let precision: String?
  public let description: String
  public let replacedParts: String?
  let withdrawnAt: Date?
  let withdrawalReason: String?
  let allowedActions: [String]

  public var title: String { (Kind(rawValue: kindCode) ?? .other).label }
  public var isWithdrawn: Bool { withdrawnAt != nil }
  public var canWithdraw: Bool { allowedActions.contains("withdraw") }

  /// « Avril 2023 · Vérifié par une intervention »
  public var detail: String {
    let date = occurredOn.flatMap { APIDay.label($0, precision: precision) } ?? "Date inconnue"
    return source == "VERIFIED" ? "\(date) · Vérifié par une intervention" : date
  }

  /// « Retiré : saisie en double »
  public var withdrawal: String? {
    isWithdrawn ? withdrawalReason.map { "Retiré : \($0)" } ?? "Retiré" : nil
  }

  enum CodingKeys: String, CodingKey {
    case id, source, description
    case kindCode = "kind"
    case occurredOn = "occurred_on"
    case precision = "occurred_on_precision"
    case replacedParts = "replaced_parts"
    case withdrawnAt = "withdrawn_at"
    case withdrawalReason = "withdrawal_reason"
    case allowedActions = "allowed_actions"
  }
}

/// Jour de l'API, sans heure : « 2023-04-01 ».
enum APIDay {
  /// Midi à Paris : le jour écrit reste le bon.
  static func date(_ text: String) -> Date? {
    let parts = text.split(separator: "-").compactMap { Int($0) }
    guard parts.count == 3 else { return nil }
    return Calendar.paris.date(
      from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 12))
  }

  static func text(_ date: Date) -> String {
    let parts = Calendar.paris.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
  }

  /// `MONTH` ou `YEAR` : le jour n'est pas connu.
  static func label(_ text: String, precision: String?) -> String? {
    guard let date = date(text) else { return nil }
    return switch precision {
    case "YEAR": String(text.prefix(4))
    case "MONTH": date.monthAndYear
    default: date.day
    }
  }
}

struct HistoryInput: Encodable, Equatable, Sendable {
  let kind: String
  let occurredOn: String?
  let description: String
  let replacedParts: String?

  enum CodingKeys: String, CodingKey {
    case kind, description
    case occurredOn = "occurred_on"
    case replacedParts = "replaced_parts"
  }
}

/// Historique technique d'un équipement, du plus récent au plus ancien. La personne y déclare ce qui précède l'application.
@MainActor
@Observable
public final class EquipmentHistoryScreen {
  public struct Content: Equatable, Sendable {
    public fileprivate(set) var entries: [HistoryEntry]
    public fileprivate(set) var hasMore: Bool
  }

  public enum State: Equatable, Sendable {
    case loading
    case loaded(Content)
    case failed(message: String)
  }

  private static let pageSize = 20

  public private(set) var state = State.loading
  public private(set) var isChanging = false
  public private(set) var error: String?
  private var isLoadingMore = false
  private let session: AppSession
  private let equipmentID: String
  /// La même tant que la saisie n'est pas enregistrée ou modifiée
  private var declaration: (input: HistoryInput, key: String)?

  public init(session: AppSession, equipmentID: String) {
    self.session = session
    self.equipmentID = equipmentID
  }

  public func clearError() { error = nil }

  public func refresh() async {
    if case .failed = state { state = .loading }
    do throws(APIError) {
      let entries = try await page(offset: 0)
      state = .loaded(Content(entries: entries, hasMore: entries.count == Self.pageSize))
      error = nil
    } catch {
      show(error)
    }
  }

  public func loadMore() async {
    guard !isLoadingMore, case .loaded(let shown) = state, shown.hasMore else { return }
    isLoadingMore = true
    defer { isLoadingMore = false }
    do throws(APIError) {
      let next = try await page(offset: shown.entries.count)
      guard case .loaded(var content) = state else { return }
      let known = Set(content.entries.map(\.id))
      content.entries += next.filter { !known.contains($0.id) }
      content.hasMore = next.count == Self.pageSize
      state = .loaded(content)
    } catch {
      show(error)
    }
  }

  private func page(offset: Int) async throws(APIError) -> [HistoryEntry] {
    try await session.api.history(
      equipmentID: equipmentID, limit: Self.pageSize, offset: offset)
  }

  private func show(_ error: APIError) {
    guard !Task.isCancelled else { return }
    if error == .sessionEnded { return session.end() }
    if case .loaded = state {
      self.error = error.message
    } else {
      state = .failed(message: error.message)
    }
  }

  /// `date` absente : la personne ne la connaît pas.
  public func declare(
    _ kind: HistoryEntry.Kind, on date: Date?, description: String, replacedParts: String
  ) async -> Bool {
    guard let description = description.filled else {
      error = "Décrivez en quelques mots ce qui s'est passé."
      return false
    }
    let input = HistoryInput(
      kind: kind.rawValue, occurredOn: date.map(APIDay.text), description: description,
      replacedParts: replacedParts.filled)
    let key = declaration?.input == input ? declaration?.key : nil
    let sent = (input: input, key: key ?? UUID().uuidString)
    declaration = sent
    return await change { api throws(APIError) in
      try await api.declare(sent.input, equipmentID: self.equipmentID, key: sent.key)
      self.declaration = nil
    }
  }

  public func withdraw(_ entry: HistoryEntry, reason: String) async -> Bool {
    guard let reason = reason.filled else {
      error = "Indiquez pourquoi vous retirez cette ligne."
      return false
    }
    return await change { api throws(APIError) in
      try await api.withdraw(
        entryID: entry.id, equipmentID: self.equipmentID, reason: String(reason.prefix(500)))
    }
  }

  private func change(
    _ action: @MainActor (APIClient) async throws(APIError) -> Void
  ) async -> Bool {
    guard !isChanging else { return false }
    isChanging = true
    error = nil
    defer { isChanging = false }
    do throws(APIError) {
      try await action(session.api)
    } catch {
      if error == .sessionEnded { session.end() } else { self.error = error.message }
      return false
    }
    await refresh()
    return true
  }
}

extension APIClient {
  /// `GET /v1/equipment/{id}/history`, lignes retirées comprises, comme sur le site
  func history(
    equipmentID: String, limit: Int, offset: Int
  ) async throws(APIError) -> [HistoryEntry] {
    let query = [
      URLQueryItem(name: "include_withdrawn", value: "true"),
      URLQueryItem(name: "limit", value: String(limit)),
      URLQueryItem(name: "offset", value: String(offset)),
    ]
    let page: Page<HistoryEntry> = try await send(
      "GET", "v1/equipment/\(equipmentID)/history", query: query
    ).decoded()
    return page.items
  }

  /// `POST /v1/equipment/{id}/history`
  func declare(
    _ entry: HistoryInput, equipmentID: String, key: String
  ) async throws(APIError) {
    _ = try await send("POST", "v1/equipment/\(equipmentID)/history", body: entry, key: key)
  }

  /// `POST /v1/equipment/{id}/history/{entryId}/withdraw`
  func withdraw(entryID: String, equipmentID: String, reason: String) async throws(APIError) {
    let path = "v1/equipment/\(equipmentID)/history/\(entryID)/withdraw"
    _ = try await send("POST", path, body: ["reason": reason])
  }
}
