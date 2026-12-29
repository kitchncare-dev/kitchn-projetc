import KitchnCore
import SwiftUI

@main
struct KitchnApp: App {
  @UIApplicationDelegateAdaptor private var delegate: AppDelegate

  var body: some Scene {
    WindowGroup {
      RootView(session: delegate.session)
        #if DEBUG
          .preferredColorScheme(
            ProcessInfo.processInfo.environment["KITCHN_DARK"] != nil ? .dark : nil)
        #endif
    }
  }
}

/// Laisse finir les envois de messages quand l'application passe en arrière-plan.
final class AppDelegate: NSObject, UIApplicationDelegate {
  let session = AppSession.current
  /// Temps accordé par le système après la sortie de l'application : une trentaine de secondes
  private var backgroundTime = UIBackgroundTaskIdentifier.invalid
  /// À appeler une fois l'envoi terminé, quand le système a réveillé l'application pour une vidéo déposée
  private var finishWakeUp: (() -> Void)?
  private var isSending = false

  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    // Pas plus tôt : avant ce moment, iOS ignore encore la couleur d'accent et la remplace par son bleu
    SystemBars.applyBrand()
    session.outbox.onSendingChange = { [weak self] in self?.sendingChanged($0) }
    return true
  }

  func application(
    _ application: UIApplication, handleEventsForBackgroundURLSession identifier: String,
    completionHandler: @escaping () -> Void
  ) {
    // Application fermée entre-temps par le système : le message est gardé, marqué comme interrompu
    guard isSending else { return completionHandler() }
    finishWakeUp = completionHandler
    requestTime()
  }

  private func sendingChanged(_ isSending: Bool) {
    self.isSending = isSending
    if isSending { return requestTime() }
    releaseTime()
    finishWakeUp?()
    finishWakeUp = nil
  }

  private func requestTime() {
    guard backgroundTime == .invalid else { return }
    backgroundTime = UIApplication.shared.beginBackgroundTask(withName: "Envoi d'un message") {
      [weak self] in
      MainActor.assumeIsolated { self?.releaseTime() }
    }
  }

  private func releaseTime() {
    guard backgroundTime != .invalid else { return }
    UIApplication.shared.endBackgroundTask(backgroundTime)
    backgroundTime = .invalid
  }
}
