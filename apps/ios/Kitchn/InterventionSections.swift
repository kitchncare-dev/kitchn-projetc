import KitchnCore
import PhotosUI
import SwiftUI

/// Démarrage de la réparation : immédiat, ou au créneau prévu avec le code du client ou une présence confirmée.
struct StartInterventionSection: View {
  let screen: MissionScreen
  let tracker: TravelTracker
  let mission: Mission
  @FocusState private var isEnteringCode: Bool

  var body: some View {
    @Bindable var screen = screen
    Section {
      if mission.canConfirmPresence {
        LabeledField("Code du client") {
          TextField("4 chiffres", text: $screen.code)
            .keyboardType(.numberPad)
            .textContentType(.oneTimeCode)
            .monospacedDigit()
            .focused($isEnteringCode)
            .onChange(of: screen.code) { _, code in
              if code.count == 4 { isEnteringCode = false }
            }
        }
        Text(mission.presence)
          .foregroundStyle(Color(.inkMuted))
        if let problem = tracker.problem {
          Text(problem)
        } else if !tracker.isConfirmingPresence {
          Button("Confirmer ma présence", systemImage: "mappin.and.ellipse") {
            tracker.confirmPresence(mission)
          }
          .frame(minHeight: 44)
        }
      }
      PrimaryButton(
        "Démarrer l'intervention", icon: "wrench.and.screwdriver",
        isRunning: screen.running == .startIntervention
      ) {
        isEnteringCode = false
        await screen.perform(.startIntervention)
      }
    } header: {
      Text("Intervention")
    } footer: {
      Text(
        mission.canConfirmPresence
          ? "Le client voit ce code dans le suivi de sa demande. Confirmer votre présence partage votre position jusqu'au démarrage, 30 minutes au plus."
          : "Le client a accepté la réparation immédiate. Il est prévenu du démarrage.")
    }
  }
}

/// Intervention démarrée : photos avant et après, puis compte rendu et fin.
struct OngoingInterventionSections: View {
  let screen: MissionScreen
  let report: InterventionReport
  let library: MediaLibrary
  let onReport: @MainActor () -> Void

  @ViewBuilder var body: some View {
    Section {
      Text(report.title)
        .fontWeight(.medium)
      PrimaryButton("Compte rendu et fin", icon: "wrench.and.screwdriver") { onReport() }
    } header: {
      Text("Intervention")
    } footer: {
      Text("Le client reçoit le compte rendu et les photos à la fin.")
    }
    if let error = screen.photos.error {
      Section { FormError(message: error) }
    }
    ForEach(PhotoKind.allCases, id: \.self) { kind in
      InterventionPhotoSection(
        photos: screen.photos, kind: kind, sent: report.photos(kind, missionID: screen.missionID),
        canAdd: report.canAddPhoto, library: library)
    }
  }
}

/// Photos d'un moment de l'intervention : envoyées, en cours d'envoi, et ajout.
private struct InterventionPhotoSection: View {
  let photos: InterventionPhotos
  let kind: PhotoKind
  let sent: [InterventionReport.MissionPhoto]
  let canAdd: Bool
  let library: MediaLibrary
  @State private var picked: [PhotosPickerItem] = []
  @State private var isTakingPhoto = false
  @State private var isPreparing = false
  @State private var refusal: String?

  var body: some View {
    Section("Photos \(kind.label.lowercased())") {
      if !sent.isEmpty {
        ScrollView(.horizontal) {
          HStack(spacing: 8) {
            ForEach(sent) { photo in
              VStack(spacing: 0) {
                MediaTile(media: photo.media, library: library, side: 88)
                Button("Retirer") { Task { await photos.remove(photo.id) } }
                  .buttonStyle(.borderless)
                  .font(.subheadline)
                  .frame(minHeight: 44)
                  .disabled(photos.removingID != nil)
                  .accessibilityLabel("Retirer cette photo")
              }
            }
          }
        }
        .scrollIndicators(.hidden)
      }
      ForEach(photos.uploads(kind)) { UploadRow(photos: photos, upload: $0) }
      if let refusal { FormError(message: refusal) }
      if isPreparing {
        ProgressView("Préparation")
      } else if canAdd {
        if UIImagePickerController.isSourceTypeAvailable(.camera) {
          Button("Prendre une photo", systemImage: "camera") { isTakingPhoto = true }
            .frame(minHeight: 44)
            .fullScreenCover(isPresented: $isTakingPhoto) {
              Camera { shot in
                isTakingPhoto = false
                guard let shot else { return }
                Task { await add([await .from(shot, limits: nil)]) }
              }
              .ignoresSafeArea()
            }
        }
        PhotosPicker(
          selection: $picked, maxSelectionCount: 10, matching: .images,
          preferredItemEncoding: .current
        ) {
          Label("Choisir des photos", systemImage: "photo.on.rectangle")
        }
        .frame(minHeight: 44)
        .onChange(of: picked) { _, items in
          guard !items.isEmpty else { return }
          picked = []
          Task { await prepare(items) }
        }
      }
    }
  }

  private func prepare(_ items: [PhotosPickerItem]) async {
    isPreparing = true
    var ready: [PreparedMedia] = []
    for item in items { ready.append(await .from(item, limits: nil)) }
    isPreparing = false
    await add(ready)
  }

  private func add(_ prepared: [PreparedMedia]) async {
    refusal = nil
    for media in prepared {
      switch media {
      case .ready(.photo(let photo), _): await photos.add(photo, kind)
      case .ready: break
      case .refused(let reason): refusal = reason
      }
    }
  }
}

/// Photo en cours d'envoi, ou restée sur le téléphone après un échec.
private struct UploadRow: View {
  let photos: InterventionPhotos
  let upload: InterventionPhotos.Upload

  var body: some View {
    HStack(spacing: 12) {
      PhotoThumbnail(photo: upload.photo, side: 56)
      if let error = upload.error {
        VStack(alignment: .leading, spacing: 0) {
          FormError(message: error)
            .font(.subheadline)
          HStack(spacing: 20) {
            Button("Renvoyer") { Task { await photos.retry(upload.id) } }
            Button("Abandonner", role: .destructive) { photos.discard(upload.id) }
          }
          .buttonStyle(.borderless)
          .frame(minHeight: 44)
        }
      } else {
        ProgressView()
        Text("Envoi de la photo")
          .foregroundStyle(Color(.inkMuted))
      }
    }
  }
}
