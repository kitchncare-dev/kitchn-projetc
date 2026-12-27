import KitchnCore
import SwiftUI

/// Aiguille entre la connexion et l'espace de la personne.
struct RootView: View {
  let session: AppSession

  var body: some View {
    content
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(Color(.paper))
      .task { await session.start() }
  }

  @ViewBuilder private var content: some View {
    switch session.state {
    case .loading:
      ProgressView()
        .controlSize(.large)
        .accessibilityLabel("Chargement")
    case .signedOut(let notice):
      SignInView(session: session, notice: notice)
    case .choosingPassword(let account):
      FirstPasswordView(session: session, account: account)
    case .signedIn(let account):
      if account.customerOrganizations.isEmpty {
        AccountView(session: session, account: account)
      } else {
        CustomerSpaceView(session: session, account: account)
      }
    case .failed(let message):
      ContentUnavailableView {
        Label("Connexion impossible", systemImage: "wifi.exclamationmark")
      } description: {
        Text(message)
      } actions: {
        PrimaryButton("Réessayer") { await session.start() }
        Button("Se déconnecter") {
          Task { await session.signOut() }
        }
        .frame(minHeight: 44)
      }
    }
  }
}
