import KitchnCore
import SwiftUI

/// Choix du nouveau rangement d'un équipement, dans le même établissement ou un autre. Présenté en feuille.
struct EquipmentMoveView: View {
  let screen: EquipmentScreen
  let organizationID: String
  /// `nil` tant qu'ils ne sont pas lus
  @State private var destinations: [EquipmentLibrary]?
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    NavigationStack {
      content
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(.paper))
        .navigationTitle("Déplacer l'équipement")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
          ToolbarItem(placement: .cancellationAction) {
            Button("Fermer") { dismiss() }
              .disabled(screen.isChanging)
          }
        }
        .task { await load() }
    }
    .interactiveDismissDisabled(screen.isChanging)
  }

  private func load() async {
    destinations = await screen.destinations(organizationID: organizationID)
  }

  @ViewBuilder private var content: some View {
    if let destinations {
      if destinations.isEmpty {
        ContentUnavailableView(
          "Aucun autre rangement", systemImage: "square.stack",
          description: Text("Ajoutez d'abord un rangement ou un établissement sur le site."))
      } else {
        List {
          if let error = screen.error { Section { FormError(message: error) } }
          Section {
            ForEach(destinations) { library in
              Button(library.place) {
                Task {
                  await screen.move(to: library)
                  if screen.error == nil { dismiss() }
                }
              }
              .foregroundStyle(Color(.ink))
              .frame(minHeight: 44)
            }
          } footer: {
            Text("Sa fiche, ses documents et son historique le suivent.")
          }
          .disabled(screen.isChanging)
        }
        .scrollContentBackground(.hidden)
      }
    } else if let error = screen.error {
      LoadFailure(message: error) { await load() }
    } else {
      ProgressView()
        .controlSize(.large)
        .accessibilityLabel("Chargement")
    }
  }
}
