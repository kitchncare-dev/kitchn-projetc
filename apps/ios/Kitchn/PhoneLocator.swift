import CoreLocation
import Foundation
import KitchnCore

/// GPS du téléphone. Continue en arrière-plan pendant un trajet, avec l'indicateur du système : le technicien conduit
/// avec une application de cartes à l'écran, puis range son téléphone sur place.
@MainActor
final class PhoneLocator: NSObject, Locator {
  /// Au-delà, une position gardée par le téléphone ne dit plus où il est
  private static let maximumAge: TimeInterval = 120

  private lazy var manager: CLLocationManager = makeManager()
  private var stream: (id: UUID, continuation: AsyncStream<LocatorUpdate>.Continuation)?

  /// Le GPS du téléphone ou, pour un parcours XCUITest, une position simulée.
  static var current: any Locator {
    #if DEBUG
      if ProcessInfo.processInfo.environment["KITCHN_FAKE_API"] != nil { return FakeLocator() }
    #endif
    return PhoneLocator()
  }

  func current() async -> Position? {
    askPermission()
    if let recent { return recent }
    manager.startUpdatingLocation()
    defer { if stream == nil { manager.stopUpdatingLocation() } }
    // Cinq secondes au plus : le départ ne doit pas attendre le GPS
    for _ in 0..<20 where !Task.isCancelled && !isDenied {
      try? await Task.sleep(for: .milliseconds(250))
      if let recent { return recent }
    }
    return nil
  }

  func updates() -> AsyncStream<LocatorUpdate> {
    stream?.continuation.finish()
    let (updates, continuation) = AsyncStream.makeStream(of: LocatorUpdate.self)
    let id = UUID()
    stream = (id, continuation)
    continuation.onTermination = { [weak self] _ in
      Task { @MainActor [weak self] in self?.stop(id) }
    }
    askPermission()
    manager.allowsBackgroundLocationUpdates = true
    manager.showsBackgroundLocationIndicator = true
    manager.startUpdatingLocation()
    reportPermission()
    return updates
  }

  private func stop(_ id: UUID) {
    guard stream?.id == id else { return }
    stream = nil
    manager.stopUpdatingLocation()
    manager.allowsBackgroundLocationUpdates = false
  }

  private func makeManager() -> CLLocationManager {
    let manager = CLLocationManager()
    manager.delegate = self
    manager.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
    manager.activityType = .otherNavigation
    // Immobile chez le client, le téléphone doit continuer : c'est ce qui confirme l'arrivée
    manager.pausesLocationUpdatesAutomatically = false
    return manager
  }

  // MARK: Autorisation

  private var isDenied: Bool {
    manager.authorizationStatus == .denied || manager.authorizationStatus == .restricted
  }

  private var isPrecise: Bool { manager.accuracyAuthorization == .fullAccuracy }

  private func askPermission() {
    if manager.authorizationStatus == .notDetermined { manager.requestWhenInUseAuthorization() }
  }

  private func reportPermission() {
    if isDenied {
      stream?.continuation.yield(.denied)
    } else if manager.authorizationStatus != .notDetermined, !isPrecise {
      stream?.continuation.yield(.imprecise)
    }
  }

  // MARK: Positions

  private var recent: Position? {
    guard isPrecise, let location = manager.location,
      location.timestamp.timeIntervalSinceNow > -Self.maximumAge
    else { return nil }
    return Position(location)
  }

  private func publish(_ update: LocatorUpdate) {
    if case .position = update, !isPrecise { return }
    stream?.continuation.yield(update)
  }

  private func permissionChanged() {
    if stream != nil, !isDenied { manager.startUpdatingLocation() }
    reportPermission()
  }
}

extension PhoneLocator: CLLocationManagerDelegate {
  // Le système appelle ces fonctions sur le fil où le gestionnaire a été créé : le principal
  nonisolated func locationManager(
    _ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]
  ) {
    guard let position = locations.last.map(Position.init) else { return }
    MainActor.assumeIsolated { publish(.position(position)) }
  }

  nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: any Error)
  {
    MainActor.assumeIsolated { publish(.unavailable) }
  }

  nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
    MainActor.assumeIsolated { permissionChanged() }
  }
}

extension Position {
  fileprivate init(_ location: CLLocation) {
    self.init(
      latitude: location.coordinate.latitude, longitude: location.coordinate.longitude,
      accuracy: location.horizontalAccuracy)
  }
}
