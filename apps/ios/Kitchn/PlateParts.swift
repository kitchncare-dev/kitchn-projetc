import KitchnCore
import SwiftUI
import Vision

/// Textes des codes (QR, Data Matrix, code-barres) d'une photo, lus sur l'iPhone. Vide si rien n'est lisible.
@Sendable func plateCodes(in photo: Data) async -> [String] {
  let found = try? await DetectBarcodesRequest().perform(on: photo)
  return (found ?? []).compactMap(\.payloadString)
}

/// Lecture de la plaque en cours ou finie : la photo, où elle en est, et de quoi la retirer.
struct PlateStatus: View {
  let form: any PlateForm

  var body: some View {
    if let message = form.plate.message {
      Section("Plaque signalétique") {
        HStack(spacing: 12) {
          if let photo = form.plate.photo { PhotoThumbnail(photo: photo, side: 56) }
          Text(message)
            .frame(maxWidth: .infinity, alignment: .leading)
          if form.plate.status == .reading { ProgressView() }
        }
        .onChange(of: message) { _, new in AccessibilityNotification.Announcement(new).post() }
        Button("Retirer la photo de la plaque", role: .destructive) { form.plate.clear() }
          .buttonStyle(.textLink)
      }
    }
  }
}

/// Sous un champ : valeur lue sur la plaque, ou proposée si la personne a écrit autre chose.
struct PlateNote: View {
  let form: any PlateForm
  let field: PlateField

  var body: some View {
    if let suggestion = form.plateSuggestion(for: field) {
      HStack {
        Text("Lu sur la plaque : \(suggestion)")
          .frame(maxWidth: .infinity, alignment: .leading)
        Button("Utiliser") { form.usePlateSuggestion(for: field) }
          .buttonStyle(.textLink)
          .accessibilityLabel("Utiliser \(suggestion)")
      }
      .font(.note)
      .foregroundStyle(Color(.inkMuted))
      .bare()
    } else if form.isFromPlate(field) {
      Text("Lu sur la plaque, à vérifier.")
        .font(.note)
        .foregroundStyle(Color(.inkMuted))
        .bare()
    }
  }
}

/// Tension, gaz, poids… : tout ce que la plaque dit d'autre, à corriger ou à retirer.
struct PlateDetails: View {
  let plate: PlateScan

  var body: some View {
    if !plate.details.isEmpty {
      Section {
        ForEach(plate.details.map(\.label), id: \.self) { label in
          LabeledField(label) {
            TextField(
              label,
              text: Binding {
                plate.value(of: label)
              } set: {
                plate.setValue($0, of: label)
              })
          }
          Button("Retirer") { plate.removeDetail(label) }
            .buttonStyle(.textLink)
            .accessibilityLabel("Retirer \(label)")
        }
      } header: {
        Text("Informations de la plaque")
      } footer: {
        Text("Utiles au technicien. Corrigez-les, ou retirez celles qui ne servent pas.")
      }
    }
  }
}
