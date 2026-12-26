import KitchnCore
import SwiftUI

/// Premier écran, provisoire : il prouve que l'application se lance et joint l'API.
struct HomeView: View {
  let status: ServiceStatus

  var body: some View {
    VStack(alignment: .leading, spacing: 24) {
      Text("Kitchn")
        .font(.largeTitle.bold())
        .accessibilityAddTraits(.isHeader)
      content
      Spacer()
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding()
    .foregroundStyle(Color(.ink))
    .background(Color(.paper))
    .task { await status.load() }
  }

  @ViewBuilder private var content: some View {
    switch status.state {
    case .loading:
      ProgressView("Connexion au service")
    case .available(let version):
      VStack(alignment: .leading, spacing: 8) {
        Text("Service disponible")
          .font(.headline)
        Text("Version \(version)")
          .foregroundStyle(Color(.inkMuted))
      }
    case .failed(let message):
      VStack(alignment: .leading, spacing: 16) {
        Text("Service injoignable")
          .font(.headline)
        Text(message)
        Button("Réessayer") {
          Task { await status.load() }
        }
        .buttonStyle(.borderedProminent)
        .buttonBorderShape(.capsule)
        .controlSize(.large)
      }
    }
  }
}
