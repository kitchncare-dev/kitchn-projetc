import Foundation
import Testing

@testable import KitchnCore

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

@MainActor
@Suite("Horaires et absences")
struct ScheduleTests {
  private static let root = "v1/me/technician-profile"
  private static let read = "GET \(root)/coverage"
  private static let save = "PUT \(root)/availability"
  private static let add = "POST \(root)/time-off"
  private let server = FakeServer()

  private func screen(_ schedule: FakeServer.Answer) async throws -> ScheduleScreen {
    await server.on("POST v1/auth/refresh", Sample.tokens("2"))
    await server.on(Self.read, schedule)
    let screen = ScheduleScreen(
      session: AppSession(api: try makeAPI(server, MemoryTokenStore("refresh-1"))))
    await screen.refresh()
    return screen
  }

  private func body() async throws -> NSDictionary {
    let data = try #require(await server.requests.last?.httpBody)
    return try #require(try JSONSerialization.jsonObject(with: data) as? NSDictionary)
  }

  @Test("à toute heure : semaine proposée, envoyée seulement si elle est choisie")
  func firstHours() async throws {
    let screen = try await screen(Self.schedule())
    #expect(screen.canEdit && !screen.hasFixedHours && !screen.hasChanges)
    #expect(screen.slots.count == 5)
    screen.hasFixedHours = true
    #expect(screen.hasChanges)
    screen.slots = []
    await screen.save()
    #expect(screen.error != nil)
    screen.set(.saturday, isOpen: true)
    await server.on(
      Self.save, Self.schedule(#"{"weekday": 6, "start": "08:00", "end": "18:00"}"#))
    await screen.save()
    #expect(screen.error == nil && screen.isSaved && !screen.hasChanges)
    #expect(
      try await body()
        == [
          "is_available": true,
          "weekly_hours": [["weekday": 6, "start": "08:00", "end": "18:00"]],
        ] as NSDictionary)
  }

  @Test("plages : ordre et chevauchement contrôlés, minuit accepté, saisie gardée à la relecture")
  func slots() async throws {
    let screen = try await screen(
      Self.schedule(#"{"weekday": 1, "start": "08:00", "end": "12:00"}"#))
    screen.addSlot(.monday)
    #expect(screen.slots[1].start == 12 * 60 && screen.slots[1].end == 20 * 60)
    screen.slots[1].startTime = screen.slots[0].startTime
    #expect(screen.problem(.monday) == "Deux plages se chevauchent.")
    await screen.save()
    #expect(await server.count(Self.save) == 0 && screen.error != nil)
    screen.slots[1].startTime = screen.slots[0].endTime
    screen.slots[1].endTime = screen.slots[1].endTime.addingTimeInterval(4 * 3600 - 60)
    #expect(screen.slots[1].hours.end == "24:00" && screen.problem(.monday) == nil)
    #expect(!screen.canAddSlot(.monday))
    screen.slots[0].endTime = screen.slots[0].startTime
    #expect(screen.problem(.monday) == "Le début doit précéder la fin.")
    await screen.refresh()
    #expect(screen.slots.count == 2 && screen.hasChanges)
    screen.set(.monday, isOpen: false)
    #expect(!screen.isOpen(.monday))
  }

  @Test("absence : journées entières à Paris, ajoutée puis retirée")
  func timeOff() async throws {
    let screen = try await screen(Self.schedule())
    let first = try Date("2027-03-27T10:00:00Z", strategy: .iso8601)
    let last = try Date("2027-03-28T10:00:00Z", strategy: .iso8601)
    await server.on(Self.add, .refusal(422, "period_in_past", "Cette période est déjà passée"))
    #expect(await !screen.addTimeOff(from: first, to: last, reason: " "))
    #expect(screen.timeOffError == "Cette période est déjà passée")
    await server.on(
      Self.add,
      .init(
        body: """
          {"id": "t1", "starts_at": "2027-03-26T23:00:00.000Z",
           "ends_at": "2027-03-28T22:00:00.000Z", "reason": "Congés"}
          """))
    #expect(await screen.addTimeOff(from: first, to: last, reason: " Congés "))
    // Passage à l'heure d'été dans la période
    #expect(
      try await body()
        == [
          "starts_at": "2027-03-26T23:00:00Z", "ends_at": "2027-03-28T22:00:00Z",
          "reason": "Congés",
        ] as NSDictionary)
    #expect(screen.timeOff.map(\.period) == ["Du sam. 27 mars au dim. 28 mars"])
    await server.on("\(Self.add)/t1/cancel", .init(body: "{}"))
    await screen.cancelTimeOff("t1")
    #expect(screen.timeOff.isEmpty && screen.timeOffError == nil)
  }

  private static func schedule(_ hours: String = "") -> FakeServer.Answer {
    .init(
      body: """
        {"availability": {"is_available": true, "weekly_hours": [\(hours)],
          "time_zone": "Europe/Paris"}, "upcoming_time_off": [], "allowed_actions": ["update"]}
        """)
  }
}
