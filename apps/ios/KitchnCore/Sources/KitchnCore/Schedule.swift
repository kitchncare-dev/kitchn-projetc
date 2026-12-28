import Foundation
import Observation

/// Horaires habituels et absences (extrait de `TechnicianCoverageDto`).
struct Schedule: Decodable, Equatable, Sendable {
  struct Availability: Decodable, Equatable, Sendable {
    let isAvailable: Bool
    let weeklyHours: [ScheduleInput.Hours]

    enum CodingKeys: String, CodingKey {
      case isAvailable = "is_available"
      case weeklyHours = "weekly_hours"
    }
  }

  let availability: Availability
  let timeOff: [TimeOff]
  let allowedActions: [String]

  enum CodingKeys: String, CodingKey {
    case availability
    case timeOff = "upcoming_time_off"
    case allowedActions = "allowed_actions"
  }
}

/// `SetAvailabilityDto` ; aucune plage : disponible à toute heure
struct ScheduleInput: Encodable, Equatable, Sendable {
  struct Hours: Codable, Equatable, Sendable {
    let weekday: Int
    let start: String
    let end: String
  }

  let isAvailable: Bool
  let weeklyHours: [Hours]

  enum CodingKeys: String, CodingKey {
    case isAvailable = "is_available"
    case weeklyHours = "weekly_hours"
  }
}

struct TimeOffInput: Encodable, Sendable {
  let startsAt: Date
  let endsAt: Date
  let reason: String?

  func encode(to encoder: any Encoder) throws {
    var container = encoder.container(keyedBy: CodingKeys.self)
    try container.encode(startsAt.formatted(.iso8601), forKey: .startsAt)
    try container.encode(endsAt.formatted(.iso8601), forKey: .endsAt)
    try container.encodeIfPresent(reason, forKey: .reason)
  }

  enum CodingKeys: String, CodingKey {
    case reason
    case startsAt = "starts_at"
    case endsAt = "ends_at"
  }
}

/// Période sans proposition. La fin enregistrée est exclue.
public struct TimeOff: Decodable, Equatable, Identifiable, Sendable {
  public let id: String
  let startsAt: Date
  let endsAt: Date
  public let reason: String?

  /// « Du lun. 4 janvier au ven. 8 janvier », « Le lun. 4 janvier de 14:00 à 18:00 »
  public var period: String {
    let first = startsAt.weekday
    let last = endsAt.addingTimeInterval(-60).weekday
    let isWholeDays = startsAt.time == "00:00" && endsAt.time == "00:00"
    if first == last {
      return isWholeDays ? "Le \(first)" : "Le \(first) de \(startsAt.time) à \(endsAt.time)"
    }
    return isWholeDays
      ? "Du \(first) au \(last)" : "Du \(startsAt.weekdayAndTime) au \(endsAt.weekdayAndTime)"
  }

  enum CodingKeys: String, CodingKey {
    case id, reason
    case startsAt = "starts_at"
    case endsAt = "ends_at"
  }
}

public enum Weekday: Int, CaseIterable, Sendable {
  case monday = 1
  case tuesday, wednesday, thursday, friday, saturday, sunday

  public var label: String {
    switch self {
    case .monday: "Lundi"
    case .tuesday: "Mardi"
    case .wednesday: "Mercredi"
    case .thursday: "Jeudi"
    case .friday: "Vendredi"
    case .saturday: "Samedi"
    case .sunday: "Dimanche"
    }
  }
}

/// Plage d'un jour, en minutes depuis minuit (1440 : minuit le soir).
public struct WeeklySlot: Equatable, Identifiable, Sendable {
  private static let midnight = 24 * 60
  /// Jour sans changement d'heure, support des sélecteurs d'heure
  private static let day = Calendar.paris.startOfDay(for: Date(timeIntervalSinceReferenceDate: 0))

  public let id = UUID()
  public let weekday: Weekday
  var start: Int
  var end: Int

  public var startTime: Date {
    get { Self.day.addingTimeInterval(Double(start * 60)) }
    set { start = Self.minutes(newValue) }
  }

  /// Un sélecteur d'heure ne connaît pas 24:00 : 23:59 en tient lieu
  public var endTime: Date {
    get { Self.day.addingTimeInterval(Double(min(end, Self.midnight - 1) * 60)) }
    set {
      let minutes = Self.minutes(newValue)
      end = minutes == Self.midnight - 1 ? Self.midnight : minutes
    }
  }

  var hours: ScheduleInput.Hours {
    .init(weekday: weekday.rawValue, start: Self.text(start), end: Self.text(end))
  }

  init(_ weekday: Weekday, from start: Int, to end: Int) {
    self.weekday = weekday
    self.start = start
    self.end = end
  }

  init?(_ hours: ScheduleInput.Hours) {
    guard let weekday = Weekday(rawValue: hours.weekday), let start = Self.minutes(hours.start),
      let end = Self.minutes(hours.end)
    else { return nil }
    self.init(weekday, from: start, to: end)
  }

  private static func minutes(_ time: Date) -> Int {
    let parts = Calendar.paris.dateComponents([.hour, .minute], from: time)
    return (parts.hour ?? 0) * 60 + (parts.minute ?? 0)
  }

  private static func minutes(_ text: String) -> Int? {
    let parts = text.split(separator: ":").compactMap { Int($0) }
    return parts.count == 2 ? parts[0] * 60 + parts[1] : nil
  }

  private static func text(_ minutes: Int) -> String {
    String(format: "%02d:%02d", minutes / 60, minutes % 60)
  }
}

/// Horaires (enregistrés ensemble) et absences (enregistrées une à une) du technicien.
@MainActor
@Observable
public final class ScheduleScreen {
  public enum State: Equatable, Sendable {
    case loading
    case loaded
    case failed(message: String)
  }

  /// 3 plages par jour : la limite de l'API sur la semaine, répartie
  private static let maximumPerDay = 3

  public private(set) var state = State.loading
  public var isAvailable = true
  /// Faux : disponible à toute heure
  public var hasFixedHours = false
  /// Gardées quand la personne hésite entre les deux ; du lundi au vendredi, 8 h à 18 h, la première fois
  public var slots = Weekday.allCases.prefix(5).map { WeeklySlot($0, from: 8 * 60, to: 18 * 60) }
  public private(set) var timeOff: [TimeOff] = []
  public private(set) var canEdit = false
  public private(set) var isSaving = false
  public private(set) var isSaved = false
  public private(set) var isChangingTimeOff = false
  public private(set) var error: String?
  public private(set) var timeOffError: String?
  private var saved: ScheduleInput?
  private let session: AppSession

  public init(session: AppSession) { self.session = session }

  private var input: ScheduleInput {
    let sorted = slots.sorted { ($0.weekday.rawValue, $0.start) < ($1.weekday.rawValue, $1.start) }
    return ScheduleInput(
      isAvailable: isAvailable, weeklyHours: hasFixedHours ? sorted.map(\.hours) : [])
  }

  public var hasChanges: Bool { saved != nil && saved != input }

  public func isOpen(_ day: Weekday) -> Bool { slots.contains { $0.weekday == day } }

  public func set(_ day: Weekday, isOpen: Bool) {
    if isOpen {
      if !self.isOpen(day) { slots.append(WeeklySlot(day, from: 8 * 60, to: 18 * 60)) }
    } else {
      slots.removeAll { $0.weekday == day }
    }
  }

  public func canAddSlot(_ day: Weekday) -> Bool {
    let own = slots.filter { $0.weekday == day }
    return !own.isEmpty && own.count < Self.maximumPerDay && own.allSatisfy { $0.end < 23 * 60 }
  }

  public func addSlot(_ day: Weekday) {
    guard canAddSlot(day), let end = slots.filter({ $0.weekday == day }).map(\.end).max() else {
      return
    }
    slots.append(WeeklySlot(day, from: end, to: end < 20 * 60 ? 20 * 60 : 24 * 60))
  }

  public func removeSlot(_ id: UUID) { slots.removeAll { $0.id == id } }

  public func problem(_ day: Weekday) -> String? {
    let own = slots.filter { $0.weekday == day }.sorted { $0.start < $1.start }
    if own.contains(where: { $0.start >= $0.end }) { return "Le début doit précéder la fin." }
    let overlaps = zip(own, own.dropFirst()).contains { $0.end > $1.start }
    return overlaps ? "Deux plages se chevauchent." : nil
  }

  public func refresh() async {
    if case .failed = state { state = .loading }
    do throws(APIError) {
      let schedule = try await session.api.schedule()
      timeOff = schedule.timeOff
      canEdit = schedule.allowedActions.contains("update")
      // Une saisie en cours a le dernier mot
      if !hasChanges, !isSaving { show(schedule) }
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

  private func show(_ schedule: Schedule) {
    isAvailable = schedule.availability.isAvailable
    let read = schedule.availability.weeklyHours.compactMap(WeeklySlot.init)
    hasFixedHours = !read.isEmpty
    if !read.isEmpty { slots = read }
    saved = input
  }

  public func save() async {
    guard !isSaving else { return }
    isSaved = false
    error = nil
    if hasFixedHours {
      if slots.isEmpty {
        error = "Choisissez au moins un jour, ou « À toute heure »."
        return
      }
      if Weekday.allCases.contains(where: { problem($0) != nil }) {
        error = "Corrigez les horaires signalés."
        return
      }
    }
    isSaving = true
    defer { isSaving = false }
    do throws(APIError) {
      show(try await session.api.save(schedule: input))
      isSaved = true
    } catch {
      if error == .sessionEnded { session.end() } else { self.error = error.message }
    }
  }

  /// Journées entières, premier et dernier jour compris. Rend `true` si l'absence est enregistrée.
  public func addTimeOff(from first: Date, to last: Date, reason: String) async -> Bool {
    let calendar = Calendar.paris
    guard let end = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: last))
    else { return false }
    let reason = reason.trimmingCharacters(in: .whitespacesAndNewlines)
    let input = TimeOffInput(
      startsAt: calendar.startOfDay(for: first), endsAt: end,
      reason: reason.isEmpty ? nil : String(reason.prefix(200)))
    return await changeTimeOff { api throws(APIError) in
      let added = try await api.add(timeOff: input)
      self.timeOff = (self.timeOff + [added]).sorted { $0.startsAt < $1.startsAt }
    }
  }

  public func cancelTimeOff(_ id: String) async {
    _ = await changeTimeOff { api throws(APIError) in
      try await api.cancelTimeOff(id)
      self.timeOff.removeAll { $0.id == id }
    }
  }

  private func changeTimeOff(
    _ change: @MainActor (APIClient) async throws(APIError) -> Void
  ) async -> Bool {
    guard !isChangingTimeOff else { return false }
    isChangingTimeOff = true
    timeOffError = nil
    defer { isChangingTimeOff = false }
    do throws(APIError) {
      try await change(session.api)
      return true
    } catch {
      if error == .sessionEnded { session.end() } else { timeOffError = error.message }
      return false
    }
  }
}
