import KitchnCore
import PhotosUI
import SwiftUI

/// Une photo, prise sur place ou choisie, réduite avant d'être rendue. Un PDF aussi, là où il est accepté.
struct PhotoPicker: View {
  var acceptsPDF = false
  let add: @MainActor (UploadedFile) -> Void
  let refuse: @MainActor (String) -> Void
  @State private var picked: PhotosPickerItem?
  @State private var isTakingPhoto = false
  @State private var isPreparing = false
  @State private var isChoosingPDF = false

  var body: some View {
    if isPreparing {
      ProgressView("Préparation")
    } else {
      if UIImagePickerController.isSourceTypeAvailable(.camera) {
        Button("Prendre une photo", systemImage: "camera") { isTakingPhoto = true }
          .fullScreenCover(isPresented: $isTakingPhoto) {
            Camera { shot in
              isTakingPhoto = false
              guard let shot else { return }
              prepare { await .from(shot, limits: nil) }
            }
            .ignoresSafeArea()
          }
      }
      library
      if acceptsPDF {
        Button("Choisir un PDF", systemImage: "doc.text") { isChoosingPDF = true }
          .fileImporter(isPresented: $isChoosingPDF, allowedContentTypes: [.pdf]) { result in
            // Un échec ici vient de l'app Fichiers, qui l'a déjà dit
            if case .success(let url) = result { read(url) }
          }
      }
    }
  }

  @ViewBuilder private var library: some View {
    let label = Label("Choisir une photo", systemImage: "photo.on.rectangle")
    #if DEBUG
      // Parcours XCUITest : une image toute faite, le sélecteur du système ne se pilote pas
      if let photo = FakeAPI.pickedPhoto {
        Button {
          add(photo)
        } label: {
          label
        }
      } else {
        picker(label)
      }
    #else
      picker(label)
    #endif
  }

  private func picker(_ label: some View) -> some View {
    PhotosPicker(selection: $picked, matching: .images, preferredItemEncoding: .current) { label }
      .onChange(of: picked) { _, item in
        guard let item else { return }
        picked = nil
        prepare { await .from(item, limits: nil) }
      }
  }

  private func read(_ url: URL) {
    Task {
      isPreparing = true
      defer { isPreparing = false }
      guard let data = await Self.data(of: url) else {
        return refuse("Ce fichier n'a pas pu être lu. Choisissez-en un autre.")
      }
      if let file = UploadedFile(pdf: data, named: url.lastPathComponent) {
        add(file)
      } else {
        refuse(UploadedFile.tooLarge)
      }
    }
  }

  /// Le fichier reste hors de l'application : sa lecture demande un accès temporaire. Trop lourd, il n'est lu qu'à peine
  /// plus que la limite.
  private static func data(of url: URL) async -> Data? {
    await Task.detached { () -> Data? in
      let isScoped = url.startAccessingSecurityScopedResource()
      defer { if isScoped { url.stopAccessingSecurityScopedResource() } }
      guard let handle = try? FileHandle(forReadingFrom: url) else { return nil }
      defer { try? handle.close() }
      return try? handle.read(upToCount: UploadedFile.maxBytes + 1)
    }.value
  }

  private func prepare(_ read: @escaping @MainActor () async -> PreparedMedia) {
    Task {
      isPreparing = true
      defer { isPreparing = false }
      switch await read() {
      case .ready(.photo(let photo), _): add(photo)
      case .ready: break
      case .refused(let reason): refuse(reason)
      }
    }
  }
}
