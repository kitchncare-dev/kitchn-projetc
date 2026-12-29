import Foundation

/// Montants engagés du mois (apps/api/src/modules/finances).
extension APIClient {
  /// `GET /v1/me/finances` ou `GET /v1/organizations/{id}/finances`
  func finances(_ side: FinanceSide, _ month: FinanceMonth) async throws(APIError) -> FinanceSummary
  {
    let query = [URLQueryItem(name: "month", value: month.key)]
    return try await send("GET", side.path, query: query).decoded()
  }

  /// `GET …/finances/operations`, la plus récente d'abord
  func financeOperations(
    _ side: FinanceSide, _ month: FinanceMonth, limit: Int, offset: Int
  ) async throws(APIError) -> [FinanceOperation] {
    let query = [
      URLQueryItem(name: "month", value: month.key),
      URLQueryItem(name: "limit", value: String(limit)),
      URLQueryItem(name: "offset", value: String(offset)),
    ]
    let page: Page<FinanceOperation> = try await send(
      "GET", "\(side.path)/operations", query: query
    ).decoded()
    return page.items
  }

  /// `GET …/finances/export` : les opérations du mois, en CSV
  func financeExport(_ side: FinanceSide, _ month: FinanceMonth) async throws(APIError) -> Data {
    let query = [URLQueryItem(name: "month", value: month.key)]
    return try await send("GET", "\(side.path)/export", query: query).body
  }
}
