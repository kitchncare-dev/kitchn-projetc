import KitchnCore
import SwiftUI

/// Fin d'un formulaire de réglages : erreur, bouton d'enregistrement dès qu'il y a un changement, ou confirmation.
struct SaveSection: View {
  let title: String
  let saved: String
  let error: String?
  let hasChanges: Bool
  let isSaving: Bool
  let isSaved: Bool
  let save: @MainActor () async -> Void

  var body: some View {
    if error != nil || hasChanges || isSaving || isSaved {
      Section {
        if let error { FormError(message: error) }
        if hasChanges || isSaving {
          PrimaryButton(title, isRunning: isSaving) { await save() }
            .bare()
        } else if isSaved {
          Label(saved, systemImage: "checkmark")
        }
      }
    }
  }
}

/// Profil refusé ou organisation suspendue : l'API refuserait la modification.
struct LockedProfileNotice: View {
  var body: some View {
    Text("Votre profil ne peut pas être modifié. Consultez votre dossier, dans votre compte.")
  }
}
