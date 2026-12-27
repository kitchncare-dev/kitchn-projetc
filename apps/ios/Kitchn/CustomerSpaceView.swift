import KitchnCore
import SwiftUI

/// Espace restaurateur : un onglet par rubrique.
struct CustomerSpaceView: View {
  let session: AppSession
  let account: Account
  /// Choix gardé sur l'appareil quand la personne est membre de plusieurs restaurants
  @AppStorage("customerOrganization") private var chosenID = ""

  var body: some View {
    TabView {
      Tab("Demandes", systemImage: "list.clipboard") {
        NavigationStack {
          requests
            .toolbar {
              if account.customerOrganizations.count > 1 {
                ToolbarItem(placement: .topBarLeading) { organizationMenu }
              }
            }
        }
      }
      Tab("Compte", systemImage: "person.crop.circle") {
        AccountView(session: session, account: account)
      }
    }
  }

  private var organization: Organization? {
    account.customerOrganizations.first { $0.id == chosenID }
      ?? account.customerOrganizations.first
  }

  @ViewBuilder private var requests: some View {
    if let organization, organization.canReadRequests {
      RequestListView(session: session, organizationID: organization.id)
        .id(organization.id)
    } else {
      ContentUnavailableView(
        "Demandes non accessibles", systemImage: "lock",
        description: Text(
          "Votre rôle ne donne pas accès aux demandes d'intervention. Demandez-le à un responsable de votre organisation."
        )
      )
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .background(Color(.paper))
    }
  }

  private var organizationMenu: some View {
    Menu {
      ForEach(account.customerOrganizations) { choice in
        Button {
          chosenID = choice.id
        } label: {
          if choice.id == organization?.id {
            Label(choice.name, systemImage: "checkmark")
          } else {
            Text(choice.name)
          }
        }
      }
    } label: {
      Label("Changer de restaurant", systemImage: "building.2")
    }
  }
}
