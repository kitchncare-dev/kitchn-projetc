import Foundation

/// Horaires et absences du technicien (apps/api/src/modules/technicians).
extension APIClient {
  /// `GET /v1/me/technician-profile/coverage`
  func schedule() async throws(APIError) -> Schedule {
    try await send("GET", "v1/me/technician-profile/coverage").decoded()
  }

  /// `PUT /v1/me/technician-profile/availability` : remplace les horaires précédents
  func save(schedule: ScheduleInput) async throws(APIError) -> Schedule {
    try await send("PUT", "v1/me/technician-profile/availability", body: schedule).decoded()
  }

  /// `POST /v1/me/technician-profile/time-off`
  func add(timeOff: TimeOffInput) async throws(APIError) -> TimeOff {
    try await send("POST", "v1/me/technician-profile/time-off", body: timeOff).decoded()
  }

  /// `POST /v1/me/technician-profile/time-off/{id}/cancel`
  func cancelTimeOff(_ id: String) async throws(APIError) {
    _ = try await send("POST", "v1/me/technician-profile/time-off/\(id)/cancel")
  }
}
