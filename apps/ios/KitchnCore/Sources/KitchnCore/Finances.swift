import Foundation
import Observation

/// Recettes du technicien, ou dépenses d'un restaurateur.
public enum FinanceSide: Equatable, Sendable {
  case technician
  case customer(organizationID: String)

  var path: String {
    switch self {
    case .technician: "v1/me/finances"
    case .customer(let id): "v1/organizations/\(id)/finances"
    }
  }
}

/// Mois civil, à l'heure de Paris.
public struct FinanceMonth: Hashable, Comparable, Sendable {
  let first: Date

  init(_ date: Date) {
    first = Calendar.paris.dateInterval(of: .month, for: date)?.start ?? date
  }

  func shifted(by months: Int) -> FinanceMonth {
    FinanceMonth(Calendar.paris.date(byAdding: .month, value: months, to: first) ?? first)
  }

  /// « 2026-12 »
  var key: String {
    let parts = Calendar.paris.dateComponents([.year, .month], from: first)
    return String(format: "%04d-%02d", parts.year ?? 0, parts.month ?? 0)
  }

  /// « Décembre 2026 »
  public var label: String {
    let text = first.monthAndYear
    return text.prefix(1).uppercased() + text.dropFirst()
  }

  public static func < (left: Self, right: Self) -> Bool { left.first < right.first }
}

/// Totaux d'un mois (`FinanceSummaryDto`). « Perçu » : ce qui revient au technicien, commission déduite.
public struct FinanceSummary: Decodable, Equatable, Sendable {
  struct Breakdown: Decodable, Equatable, Sendable {
    let parts: Int
    let labor: Int
    let other: Int

    enum CodingKeys: String, CodingKey {
      case parts = "parts_cents"
      case labor = "labor_cents"
      case other = "other_cents"
    }
  }

  public struct Group: Decodable, Equatable, Identifiable, Sendable {
    public let id: String
    public let name: String
    let detail: String
    let totalCents: Int
    let count: Int

    public var total: String { money(totalCents, currency: nil) }
    public var summary: String {
      let operations = "\(count) opération\(count > 1 ? "s" : "")"
      return detail.isEmpty ? operations : "\(operations) · \(detail)"
    }

    enum CodingKeys: String, CodingKey {
      case id, name, detail, count
      case totalCents = "total_cents"
    }
  }

  public struct Groups: Decodable, Equatable, Sendable {
    struct Others: Decodable, Equatable, Sendable {
      let count: Int
      let totalCents: Int

      enum CodingKeys: String, CodingKey {
        case count
        case totalCents = "total_cents"
      }
    }

    public let items: [Group]
    let others: Others?

    /// Au-delà des premiers, additionnés par l'API
    public var remainder: (label: String, total: String)? {
      others.map { ("Autres (\($0.count))", money($0.totalCents, currency: nil)) }
    }
  }

  let totalCents: Int
  let travelCents: Int
  let repairSubtotalCents: Int
  let repairVATCents: Int
  let netTotalCents: Int?
  let netTravelCents: Int?
  let previousTotalCents: Int
  let previousNetTotalCents: Int?
  let breakdown: Breakdown
  public let operationsCount: Int
  public let establishments: Groups?
  public let equipment: Groups?

  public func total(net: Bool) -> String {
    money((net ? netTotalCents : nil) ?? totalCents, currency: nil)
  }

  /// « +20 % par rapport au mois précédent (100,00 €) »
  public func comparison(net: Bool) -> String {
    let total = (net ? netTotalCents : nil) ?? totalCents
    let previous = (net ? previousNetTotalCents : nil) ?? previousTotalCents
    let amount = money(previous, currency: nil)
    guard previous > 0 else { return "\(amount) le mois précédent" }
    let change = Int((Double(total - previous) / Double(previous) * 100).rounded())
    return "\(change > 0 ? "+" : "")\(change) % par rapport au mois précédent (\(amount))"
  }

  /// Répartition du total ; une nature absente du mois ne s'affiche pas.
  public func natures(net: Bool) -> [(label: String, amount: String)] {
    [
      ("Déplacements", (net ? netTravelCents : nil) ?? travelCents),
      ("Main-d'œuvre", breakdown.labor),
      ("Pièces", breakdown.parts),
      ("Autres", breakdown.other),
    ].filter { $0.1 != 0 }.map { ($0.0, money($0.1, currency: nil)) }
  }

  /// `nil` sans réparation ce mois-ci
  public var repairTaxes: (subtotal: String, vat: String)? {
    guard repairSubtotalCents > 0 else { return nil }
    return (money(repairSubtotalCents, currency: nil), money(repairVATCents, currency: nil))
  }

  enum CodingKeys: String, CodingKey {
    case breakdown
    case totalCents = "total_cents"
    case travelCents = "travel_cents"
    case repairSubtotalCents = "repair_subtotal_cents"
    case repairVATCents = "repair_vat_cents"
    case netTotalCents = "net_total_cents"
    case netTravelCents = "net_travel_cents"
    case previousTotalCents = "previous_total_cents"
    case previousNetTotalCents = "previous_net_total_cents"
    case operationsCount = "operations_count"
    case establishments = "by_establishment"
    case equipment = "by_equipment"
  }
}

/// Déplacement dû ou devis accepté (`FinanceOperationDto`).
public struct FinanceOperation: Decodable, Equatable, Identifiable, Sendable {
  public let id: String
  let kind: String
  let occurredAt: Date
  let establishmentName: String
  public let equipmentName: String
  let amountCents: Int
  let netCents: Int?

  public func amount(net: Bool) -> String {
    money((net ? netCents : nil) ?? amountCents, currency: nil)
  }

  public var summary: String {
    let label: String? =
      switch kind {
      case "TRAVEL": "Déplacement"
      case "REPAIR": "Réparation"
      default: nil
      }
    return [occurredAt.shortDay, label, establishmentName].compactMap(\.self)
      .filter { !$0.isEmpty }.joined(separator: " · ")
  }

  enum CodingKeys: String, CodingKey {
    case id, kind
    case occurredAt = "occurred_at"
    case establishmentName = "establishment_name"
    case equipmentName = "equipment_name"
    case amountCents = "amount_cents"
    case netCents = "net_cents"
  }
}

/// Fichier à partager ou à enregistrer.
public struct FinanceExport: Equatable, Sendable {
  public let name: String
  public let data: Data
}

/// Finances, mois par mois. Un mois déjà lu se réaffiche aussitôt, puis se met à jour.
@MainActor
@Observable
public final class FinanceScreen {
  public struct Content: Equatable, Sendable {
    public let summary: FinanceSummary
    public fileprivate(set) var operations: [FinanceOperation]
    public fileprivate(set) var hasMore: Bool
  }

  private static let pageSize = 20

  public let side: FinanceSide
  public private(set) var month: FinanceMonth
  /// Échec de la dernière lecture du mois affiché
  public private(set) var error: String?
  private var contents: [FinanceMonth: Content] = [:]
  private let currentMonth: FinanceMonth
  private let session: AppSession
  public private(set) var isExporting = false
  private var isLoadingMore = false

  public init(session: AppSession, side: FinanceSide, now: Date) {
    self.session = session
    self.side = side
    currentMonth = FinanceMonth(now)
    month = currentMonth
  }

  /// `nil` tant que le mois affiché n'a pas été lu
  public var content: Content? { contents[month] }
  public var canShowNext: Bool { month < currentMonth }

  public func showPrevious() { show(month.shifted(by: -1)) }

  public func showNext() {
    if canShowNext { show(month.shifted(by: 1)) }
  }

  private func show(_ month: FinanceMonth) {
    self.month = month
    error = nil
  }

  public func refresh() async {
    let month = month
    error = nil
    async let summary = session.api.finances(side, month)
    async let operations = session.api.financeOperations(
      side, month, limit: Self.pageSize, offset: 0)
    do {
      let (summary, operations) = try await (summary, operations)
      contents[month] = Content(
        summary: summary, operations: operations, hasMore: operations.count == Self.pageSize)
    } catch {
      fail(error, month)
    }
  }

  /// Opérations du mois affiché, pour un tableur ; `nil` après un échec, expliqué dans `error`.
  public func export() async -> FinanceExport? {
    let month = month
    guard !isExporting else { return nil }
    isExporting = true
    error = nil
    defer { isExporting = false }
    do {
      let data = try await session.api.financeExport(side, month)
      let name = side == .technician ? "recettes" : "depenses"
      return FinanceExport(name: "\(name)-\(month.key).csv", data: data)
    } catch {
      fail(error, month)
      return nil
    }
  }

  /// La suite des opérations, quand la personne arrive au bout.
  public func loadMore() async {
    let month = month
    guard !isLoadingMore, let shown = contents[month], shown.hasMore else { return }
    isLoadingMore = true
    defer { isLoadingMore = false }
    do {
      let next = try await session.api.financeOperations(
        side, month, limit: Self.pageSize, offset: shown.operations.count)
      // Une opération ajoutée entre-temps décale les pages
      let known = Set(contents[month]?.operations.map(\.id) ?? [])
      contents[month]?.operations += next.filter { !known.contains($0.id) }
      contents[month]?.hasMore = next.count == Self.pageSize
    } catch {
      fail(error, month)
    }
  }

  private func fail(_ error: any Error, _ month: FinanceMonth) {
    guard !Task.isCancelled, let error = error as? APIError else { return }
    if error == .sessionEnded { return session.end() }
    if month == self.month { self.error = error.message }
  }
}
