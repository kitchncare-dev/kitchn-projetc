import Foundation

/// Dates et montants comme sur le site : en français, à l'heure de Paris, quel que soit le réglage du téléphone.
extension Date {
  /// « 24 décembre 2026 »
  var day: String { formatted(Self.style.day().month(.wide).year()) }
  /// « 24 décembre à 14:05 »
  public var dayAndTime: String { "\(formatted(Self.style.day().month(.wide))) à \(time)" }
  /// « mar. 8 décembre à 09:00 »
  var weekdayAndTime: String {
    "\(weekday) à \(time)"
  }
  /// « lun. 4 janvier »
  var weekday: String { formatted(Self.style.weekday(.abbreviated).day().month(.wide)) }
  /// « 24 déc. »
  var shortDay: String { formatted(Self.style.day().month(.abbreviated)) }
  /// « décembre 2026 »
  var monthAndYear: String { formatted(Self.style.month(.wide).year()) }
  /// « 14:05 » aujourd'hui, « 24 déc., 14:05 » un autre jour
  func recent(now: Date = .now) -> String {
    day == now.day ? time : "\(shortDay), \(time)"
  }
  /// « 14:05 »
  var time: String { formatted(Self.style.hour(.twoDigits(amPM: .omitted)).minute(.twoDigits)) }

  private static let style = Date.FormatStyle(
    locale: Locale(identifier: "fr_FR"),
    timeZone: .paris)

  /// 9 h à Paris, dans quelques jours
  static func atNine(daysFromNow days: Int, now: Date) -> Date? {
    let calendar = Calendar.paris
    return calendar.date(byAdding: .day, value: days, to: now).flatMap {
      calendar.date(bySettingHour: 9, minute: 0, second: 0, of: $0)
    }
  }
}

extension Calendar {
  /// Calendrier français, semaine du lundi au dimanche
  public static let paris: Calendar = {
    var calendar = Calendar(identifier: .gregorian)
    calendar.locale = Locale(identifier: "fr_FR")
    calendar.timeZone = .paris
    return calendar
  }()
}

extension TimeZone {
  public static let paris = TimeZone(identifier: "Europe/Paris") ?? .current
}

/// « 42,00 € »
func money(_ cents: Int, currency: String?) -> String {
  (Decimal(cents) / 100).formatted(
    .currency(code: currency ?? "EUR").locale(Locale(identifier: "fr_FR")))
}
